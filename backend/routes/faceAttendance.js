/**
 * routes/faceAttendance.js
 * ========================
 * Bridge between E-MIKHA (ADM) and the Face Detection Model FastAPI service.
 *
 * The Face Detection Model runs at http://localhost:8000 (FastAPI, Python).
 * This router:
 *   - Proxies enrollment and session requests to that service.
 *   - Receives recognition events and runs them through the confirmation
 *     logic exposed by /api/v1/integration/attendance/events.
 *   - On CONFIRMED_PRESENT writes an attendance record into the ADM SQLite
 *     database so the existing attendance UI shows the face-marked entries
 *     alongside manually-marked ones.
 *
 * All endpoints are prefixed /api/face-attendance in the ADM Express app.
 *
 * Endpoints
 * ---------
 *  GET    /health                      – check if FastAPI service is reachable
 *  GET    /students                    – list enrolled students (from FastAPI)
 *  POST   /students/:studentId/enroll  – forward image upload to FastAPI enroll
 *  DELETE /students/:studentId         – remove face data from FastAPI
 *  POST   /sessions                    – create a new attendance session in FastAPI
 *  GET    /sessions                    – list sessions from FastAPI
 *  POST   /sessions/:sessionId/close   – close a FastAPI session
 *  POST   /sessions/:sessionId/recognize – submit a webcam frame, get recognized
 *                                          faces, run through engine, write ADM attendance
 *  GET    /sessions/:sessionId/records – attendance records for a session
 */

const express  = require('express');
const https    = require('https');
const http     = require('http');
const { URL }  = require('url');
const db       = require('../database');

const router = express.Router();

// ── FastAPI service base URL ────────────────────────────────────────────────
const FACE_API = process.env.FACE_API_URL || 'http://localhost:8000';

// ── Helpers ────────────────────────────────────────────────────────────────

const dbGet = (sql, params) => new Promise((resolve, reject) =>
  db.get(sql, params, (err, row) => err ? reject(err) : resolve(row))
);
const dbRun = (sql, params) => new Promise((resolve, reject) =>
  db.run(sql, params, function (err) { err ? reject(err) : resolve({ lastID: this.lastID, changes: this.changes }); })
);

/**
 * Call the FastAPI service.
 * @param {string} method  – HTTP method (GET, POST, DELETE…)
 * @param {string} path    – e.g. '/api/health'
 * @param {object|null} body – JSON body, or null
 * @returns {Promise<{status: number, data: any}>}
 */
function callFaceApi(method, path, body = null) {
  return new Promise((resolve, reject) => {
    const target = new URL(FACE_API + path);
    const payload = body ? JSON.stringify(body) : null;

    const options = {
      hostname: target.hostname,
      port    : target.port || (target.protocol === 'https:' ? 443 : 80),
      path    : target.pathname + target.search,
      method  : method.toUpperCase(),
      headers : {
        'Content-Type': 'application/json',
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
      },
    };

    const lib = target.protocol === 'https:' ? https : http;
    const req = lib.request(options, (res) => {
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(raw) });
        } catch {
          resolve({ status: res.statusCode, data: raw });
        }
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/**
 * Write a confirmed attendance record into the ADM SQLite database.
 * Uses the same upsert pattern as the existing attendance route so the
 * existing UI picks it up without any schema changes.
 *
 * @param {string} studentId   – ADM studentId (e.g. "S1001")
 * @param {string} course      – course name string
 * @param {string} date        – "YYYY-MM-DD"
 * @param {string} status      – "present" | "late"
 */
async function writeAdmAttendance(studentId, course, date, status) {
  await dbRun(
    `INSERT INTO attendance (studentId, course, date, status)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(studentId, course, date) DO UPDATE SET status = excluded.status`,
    [studentId, course, date, status.toLowerCase()]
  );
}

// ── Routes ─────────────────────────────────────────────────────────────────

// GET /health — check FastAPI service is up
router.get('/health', async (req, res) => {
  try {
    const { status: httpStatus, data } = await callFaceApi('GET', '/api/health');
    res.status(httpStatus).json({ adm_bridge: 'ok', face_service: data });
  } catch (err) {
    res.status(503).json({
      adm_bridge  : 'ok',
      face_service: 'unreachable',
      error       : err.message,
      hint        : `Make sure the Face Detection Model is running: cd "Face_detection_Model" && uvicorn backend.app.main:app --port 8000`,
    });
  }
});

// GET /students — list face-enrolled students from FastAPI
router.get('/students', async (req, res) => {
  try {
    const { status: httpStatus, data } = await callFaceApi('GET', '/api/students');
    res.status(httpStatus).json(data);
  } catch (err) {
    res.status(502).json({ success: false, message: 'Face service unreachable', error: err.message });
  }
});

// POST /students/:studentId/enroll — forward base64 image to FastAPI as multipart
// Body: { image: '<base64 string>', name: 'Student Name' }
router.post('/students/:studentId/enroll', async (req, res) => {
  const { studentId } = req.params;
  const { image, name } = req.body;

  if (!image) {
    return res.status(400).json({ success: false, message: 'image (base64) is required' });
  }

  try {
    // Ensure student record exists in FastAPI (create if missing)
    await callFaceApi('POST', '/api/students', { student_id: studentId, name: name || studentId });

    // Convert base64 → binary and POST as multipart/form-data
    // The FastAPI endpoint expects a file upload, so we build the boundary manually.
    const base64Data = image.includes(',') ? image.split(',')[1] : image;
    const imgBuffer  = Buffer.from(base64Data, 'base64');

    const boundary = '----FormBoundary' + Math.random().toString(36).slice(2);
    const header   = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="face.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`
    );
    const footer   = Buffer.from(`\r\n--${boundary}--\r\n`);
    const body     = Buffer.concat([header, imgBuffer, footer]);

    const target = new URL(`${FACE_API}/api/students/${encodeURIComponent(studentId)}/enroll`);
    const options = {
      hostname: target.hostname,
      port    : target.port || 80,
      path    : target.pathname,
      method  : 'POST',
      headers : {
        'Content-Type'  : `multipart/form-data; boundary=${boundary}`,
        'Content-Length': body.length,
      },
    };

    await new Promise((resolve, reject) => {
      const req2 = http.request(options, (resp) => {
        let raw = '';
        resp.on('data', (c) => { raw += c; });
        resp.on('end', () => {
          try { resolve({ status: resp.statusCode, data: JSON.parse(raw) }); }
          catch { resolve({ status: resp.statusCode, data: raw }); }
        });
      });
      req2.on('error', reject);
      req2.write(body);
      req2.end();
    }).then(({ status: httpStatus, data }) => res.status(httpStatus).json(data));

  } catch (err) {
    res.status(502).json({ success: false, message: 'Face service unreachable', error: err.message });
  }
});

// DELETE /students/:studentId — remove face data
router.delete('/students/:studentId', async (req, res) => {
  try {
    const { status: httpStatus, data } = await callFaceApi('DELETE', `/api/students/${req.params.studentId}`);
    res.status(httpStatus).json(data);
  } catch (err) {
    res.status(502).json({ success: false, message: 'Face service unreachable', error: err.message });
  }
});

// POST /sessions — create a new attendance session
// Body: { class_name, session_date?, start_time?, late_after_minutes?, emikha_course, emikha_teacher_email? }
router.post('/sessions', async (req, res) => {
  const { class_name, session_date, start_time, late_after_minutes, emikha_course, emikha_teacher_email } = req.body;

  if (!class_name && !emikha_course) {
    return res.status(400).json({ success: false, message: 'class_name or emikha_course is required' });
  }

  try {
    const { status: httpStatus, data } = await callFaceApi('POST', '/api/sessions', {
      class_name           : class_name || emikha_course,
      session_date,
      start_time,
      late_after_minutes   : late_after_minutes ?? 10,
      emikha_course        : emikha_course || class_name,
      emikha_teacher_email,
    });
    res.status(httpStatus).json(data);
  } catch (err) {
    res.status(502).json({ success: false, message: 'Face service unreachable', error: err.message });
  }
});

// GET /sessions — list all sessions
router.get('/sessions', async (req, res) => {
  try {
    const { status: httpStatus, data } = await callFaceApi('GET', '/api/sessions');
    res.status(httpStatus).json(data);
  } catch (err) {
    res.status(502).json({ success: false, message: 'Face service unreachable', error: err.message });
  }
});

// POST /sessions/:sessionId/close — close a session
router.post('/sessions/:sessionId/close', async (req, res) => {
  try {
    const { status: httpStatus, data } = await callFaceApi('POST', `/api/sessions/${req.params.sessionId}/close`);
    res.status(httpStatus).json(data);
  } catch (err) {
    res.status(502).json({ success: false, message: 'Face service unreachable', error: err.message });
  }
});

// GET /sessions/:sessionId/records — attendance records for a session
router.get('/sessions/:sessionId/records', async (req, res) => {
  try {
    const { status: httpStatus, data } = await callFaceApi('GET', `/api/attendance/${req.params.sessionId}`);
    res.status(httpStatus).json(data);
  } catch (err) {
    res.status(502).json({ success: false, message: 'Face service unreachable', error: err.message });
  }
});

/**
 * POST /sessions/:sessionId/recognize
 * =====================================
 * Core integration endpoint called by the React frontend every 2 seconds.
 *
 * Body: {
 *   image  : '<base64 webcam frame>',
 *   course : 'Mathematics',   // ADM course name
 *   date   : 'YYYY-MM-DD',    // defaults to today
 * }
 *
 * Flow:
 *  1. POST the frame to FastAPI /api/recognize-frame → get face list with
 *     student_id, similarity, recognized, location per face.
 *  2. For every recognized face, POST to FastAPI
 *     /api/v1/integration/attendance/events → runs confirmation debounce engine.
 *  3. For every CONFIRMED_PRESENT decision, write an attendance record
 *     into the ADM SQLite database.
 *  4. Return all per-face decisions to the frontend for live overlay.
 */
router.post('/sessions/:sessionId/recognize', async (req, res) => {
  const { sessionId } = req.params;
  const { image, course, date } = req.body;

  if (!image) {
    return res.status(400).json({ success: false, message: 'image (base64) is required' });
  }

  const attendanceDate = date || new Date().toISOString().slice(0, 10);

  // ── Step 1: Detect + recognise all faces in frame ──────────────
  let faceList = [];
  try {
    const { status: httpStatus, data } = await callFaceApi('POST', '/api/recognize-frame', {
      image,
      threshold: 0.35,
    });

    if (httpStatus !== 200 || !data.success) {
      return res.status(502).json({
        success: false,
        message: 'Face recognition failed',
        detail : data,
      });
    }

    faceList = data.faces || [];
  } catch (err) {
    return res.status(502).json({ success: false, message: 'Face service unreachable', error: err.message });
  }

  if (faceList.length === 0) {
    return res.json({ success: true, session_id: sessionId, results: [], message: 'No faces detected' });
  }

  // ── Step 2 & 3: Run each face through the attendance engine ────
  const results = [];

  for (const face of faceList) {
    // Skip unrecognized faces — no attendance event needed
    const faceResult = {
      face_student_id: face.student_id || 'Unknown',
      name           : face.name       || 'Unknown',
      similarity     : face.similarity,
      recognized     : face.recognized,
      location       : face.location,
      attendance_recorded: false,
    };

    if (!face.recognized || !face.student_id) {
      faceResult.reason = 'unknown_face';
      results.push(faceResult);
      continue;
    }

    try {
      // Submit to FastAPI attendance engine
      const { data: decision } = await callFaceApi('POST', '/api/v1/integration/attendance/events', {
        student_id : face.student_id,
        session_id : sessionId,
        recognized : true,
        similarity : face.similarity,
      });

      faceResult.attendance_recorded    = decision.attendance_recorded || false;
      faceResult.status                 = decision.status;
      faceResult.reason                 = decision.reason;
      faceResult.confirmation_count     = decision.confirmation_count;
      faceResult.confirmations_required = decision.confirmations_required;

      // ── Write to ADM SQLite on confirmation ──────────────────
      if (decision.attendance_recorded && course) {
        // The face student_id may match the ADM studentId directly
        // (teacher enrolls using ADM studentId as the face ID)
        const admStudent = await dbGet(
          'SELECT studentId FROM students WHERE studentId = ?',
          [face.student_id]
        );

        if (admStudent) {
          const admStatus = decision.status === 'LATE' ? 'late' : 'present';
          await writeAdmAttendance(face.student_id, course, attendanceDate, admStatus);
          faceResult.adm_attendance_written = true;
        } else {
          faceResult.adm_attendance_written = false;
          faceResult.adm_warning = `Student "${face.student_id}" not found in ADM — face attendance NOT synced`;
        }
      }

    } catch (err) {
      faceResult.error = err.message;
    }

    results.push(faceResult);
  }

  res.json({ success: true, session_id: sessionId, results });
});

module.exports = router;
