/**
 * FaceAttendance.jsx
 * ==================
 * Teacher/Admin page for running a live face-recognition attendance session.
 *
 * Flow:
 *  1. Configure – pick course, date, late-after minutes.
 *  2. Start Session – calls POST /api/face-attendance/sessions via ADM backend.
 *  3. Webcam loop – every 2 s a frame is captured and sent to FastAPI via the
 *     ADM bridge (POST /api/face-attendance/sessions/:id/recognize).
 *     The bridge returns per-face decisions from the AttendanceEngine.
 *  4. Live overlay – shows recognised students in a "Present" list with their
 *     status (PRESENT / LATE / OBSERVING).
 *  5. End Session – closes the FastAPI session; attendance is already written
 *     to ADM SQLite for every CONFIRMED_PRESENT event.
 *
 * Also includes:
 *  • Enroll tab  – let teacher capture a student's face and register it.
 *  • Service Health indicator.
 */

import { useState, useEffect, useRef, useCallback } from 'react';

const API = 'http://localhost:3001/api/face-attendance';

// ── helpers ──────────────────────────────────────────────────────────────────

async function apiFetch(path, options = {}) {
  const res = await fetch(API + path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  return res.json();
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function nowHHMM() {
  return new Date().toTimeString().slice(0, 5);
}

// Capture a JPEG frame from a <video> element as a base64 data-URL
function captureFrame(videoEl, quality = 0.7) {
  const canvas = document.createElement('canvas');
  canvas.width  = videoEl.videoWidth  || 640;
  canvas.height = videoEl.videoHeight || 480;
  canvas.getContext('2d').drawImage(videoEl, 0, 0);
  return canvas.toDataURL('image/jpeg', quality);
}

// ── Status badge ──────────────────────────────────────────────────────────────
function StatusBadge({ status }) {
  const map = {
    CONFIRMED_PRESENT: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    ALREADY_PRESENT  : 'bg-emerald-500/10 text-emerald-400/70 border-emerald-500/20',
    LATE             : 'bg-amber-500/20   text-amber-300    border-amber-500/30',
    OBSERVING        : 'bg-blue-500/20    text-blue-300     border-blue-500/30',
    UNKNOWN          : 'bg-slate-500/20   text-slate-400    border-slate-500/20',
  };
  const label = {
    CONFIRMED_PRESENT: '✓ Present',
    ALREADY_PRESENT  : '✓ Present',
    LATE             : '⏰ Late',
    OBSERVING        : '👁 Observing',
    UNKNOWN          : '? Unknown',
  };
  const cls = map[status] || map.UNKNOWN;
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${cls}`}>
      {label[status] || status}
    </span>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function FaceAttendance() {
  const user = JSON.parse(localStorage.getItem('user') || '{}');

  // ── Service health ──────────────────────────────────────────────────────
  const [health, setHealth] = useState(null);   // null | 'ok' | 'error'
  const [healthDetail, setHealthDetail] = useState('');

  useEffect(() => {
    apiFetch('/health')
      .then(d => {
        const ok = d.face_service?.components?.ai_detection?.status === 'ready';
        setHealth(ok ? 'ok' : 'warn');
        setHealthDetail(ok
          ? 'Face Detection Model is ready'
          : 'Face model loaded but some components may be starting up');
      })
      .catch(() => {
        setHealth('error');
        setHealthDetail('Face Detection Model is unreachable. Start it with: uvicorn backend.app.main:app --port 8000');
      });
  }, []);

  // ── Tabs ────────────────────────────────────────────────────────────────
  const [tab, setTab] = useState('session'); // 'session' | 'enroll'

  // ── Courses (for dropdowns) ─────────────────────────────────────────────
  const [courses, setCourses] = useState([]);
  useEffect(() => {
    fetch('http://localhost:3001/api/courses')
      .then(r => r.json())
      .then(d => setCourses(d.data || d.courses || []))
      .catch(() => {});
  }, []);

  // ── Enrolled face students ──────────────────────────────────────────────
  const [enrolled, setEnrolled] = useState([]);
  const refreshEnrolled = useCallback(() => {
    apiFetch('/students').then(d => setEnrolled(d.students || [])).catch(() => {});
  }, []);
  useEffect(() => { refreshEnrolled(); }, [refreshEnrolled]);

  // ═══════════════════════════════════════════════════════════════════════
  // SESSION tab state
  // ═══════════════════════════════════════════════════════════════════════

  const [sessionConfig, setSessionConfig] = useState({
    course           : '',
    date             : today(),
    start_time       : nowHHMM(),
    late_after_minutes: 10,
  });

  const [session, setSession]           = useState(null);   // active session object
  const [sessionStatus, setSessionStatus] = useState('idle');  // idle | starting | active | closing | closed
  const [sessionMsg, setSessionMsg]     = useState('');

  // Live recognition results: Map studentId → { name, decision, similarity, count, required }
  const [liveResults, setLiveResults]   = useState(new Map());
  const [scanActive, setScanActive]     = useState(false);
  const [scanning, setScanning]         = useState(false);  // true during one API call
  const [frameCount, setFrameCount]     = useState(0);

  // Webcam
  const videoRef      = useRef(null);
  const streamRef     = useRef(null);
  const scanIntervalRef = useRef(null);

  // Start webcam
  const startWebcam = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch (err) {
      setSessionMsg('Could not access webcam: ' + err.message);
    }
  }, []);

  // Stop webcam
  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  // ── Start session ───────────────────────────────────────────────────────
  const startSession = async () => {
    if (!sessionConfig.course) { setSessionMsg('Please select a course.'); return; }
    setSessionStatus('starting');
    setSessionMsg('');
    try {
      const data = await apiFetch('/sessions', {
        method: 'POST',
        body  : JSON.stringify({
          class_name           : sessionConfig.course,
          emikha_course        : sessionConfig.course,
          session_date         : sessionConfig.date,
          start_time           : sessionConfig.start_time,
          late_after_minutes   : Number(sessionConfig.late_after_minutes),
          emikha_teacher_email : user.email || '',
        }),
      });

      if (data.session_id || data.id) {
        setSession(data);
        setSessionStatus('active');
        setLiveResults(new Map());
        await startWebcam();
        startScanLoop(data.session_id || data.id, sessionConfig.course);
      } else {
        setSessionStatus('idle');
        setSessionMsg(data.detail || data.message || 'Failed to start session.');
      }
    } catch (err) {
      setSessionStatus('idle');
      setSessionMsg('Error: ' + err.message);
    }
  };

  // ── Scan loop ───────────────────────────────────────────────────────────
  const startScanLoop = useCallback((sessionId, course) => {
    setScanActive(true);
    scanIntervalRef.current = setInterval(async () => {
      if (!videoRef.current || !videoRef.current.videoWidth) return;
      setScanning(true);
      try {
        const frame = captureFrame(videoRef.current);

        // We send the raw frame to the backend bridge.
        // The bridge calls FastAPI /recognize first, gets face list, then calls
        // /api/v1/integration/attendance/events per face. But our bridge's
        // /sessions/:id/recognize endpoint expects pre-detected face results.
        //
        // Instead, we directly call FastAPI recognize via a separate lightweight
        // endpoint, then forward the results to the bridge.
        // For simplicity we call the Node bridge which accepts raw image too:
        // POST /api/face-attendance/sessions/:id/recognize
        // with { faces: [{student_id, similarity, recognized}], course, date }
        //
        // However, the bridge's recognize endpoint expects already-detected faces.
        // So we first hit FastAPI directly for detection+recognition, then pass
        // results to the bridge for engine processing + ADM write.

        // Step 1: detect+recognize via FastAPI directly
        let faces = [];
        try {
          const recRes = await fetch('http://localhost:8000/api/v1/integration/recognize-frame', {
            method : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body   : JSON.stringify({ image: frame, session_id: sessionId }),
          });
          if (recRes.ok) {
            const recData = await recRes.json();
            faces = recData.faces || [];
          }
        } catch {
          // FastAPI may not have a /recognize-frame endpoint — fall back to the
          // ADM bridge which will proxy a plain recognition call.
          const fallbackRes = await apiFetch(`/sessions/${sessionId}/recognize`, {
            method: 'POST',
            body  : JSON.stringify({ image: frame, course, date: today(), faces: [] }),
          });
          // If bridge returns results directly, use them
          if (fallbackRes.results) {
            setFrameCount(c => c + 1);
            updateLiveResults(fallbackRes.results);
            setScanning(false);
            return;
          }
        }

        if (faces.length === 0) { setScanning(false); return; }

        // Step 2: forward face decisions to bridge for engine processing + ADM write
        const bridgeRes = await apiFetch(`/sessions/${sessionId}/recognize`, {
          method: 'POST',
          body  : JSON.stringify({ faces, course, date: today() }),
        });

        setFrameCount(c => c + 1);
        if (bridgeRes.results) updateLiveResults(bridgeRes.results);
      } catch (err) {
        console.warn('[FaceAttendance] scan error:', err.message);
      } finally {
        setScanning(false);
      }
    }, 2000); // scan every 2 seconds
  }, []);

  const updateLiveResults = (results) => {
    setLiveResults(prev => {
      const next = new Map(prev);
      for (const r of results) {
        if (!r.face_student_id || r.face_student_id === 'Unknown') continue;
        const existing = next.get(r.face_student_id);
        // Once confirmed, don't downgrade
        if (existing?.decision === 'CONFIRMED_PRESENT' || existing?.decision === 'ALREADY_PRESENT') continue;
        next.set(r.face_student_id, {
          name      : r.name       || r.face_student_id,
          decision  : r.attendance_recorded ? (r.status === 'LATE' ? 'LATE' : 'CONFIRMED_PRESENT')
                                            : (r.reason || r.decision || 'OBSERVING'),
          similarity: r.similarity ?? null,
          count     : r.confirmation_count ?? null,
          required  : r.confirmations_required ?? null,
          admWritten: r.adm_attendance_written ?? false,
        });
      }
      return next;
    });
  };

  const stopScanLoop = () => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    setScanActive(false);
  };

  // ── End session ──────────────────────────────────────────────────────────
  const endSession = async () => {
    if (!session) return;
    setSessionStatus('closing');
    stopScanLoop();
    stopWebcam();
    try {
      const sid = session.session_id || session.id;
      await apiFetch(`/sessions/${sid}/close`, { method: 'POST' });
      setSessionStatus('closed');
      setSessionMsg(`Session closed. ${presentCount()} student(s) marked present.`);
    } catch (err) {
      setSessionStatus('closed');
      setSessionMsg('Session ended (close request failed: ' + err.message + ')');
    }
  };

  const resetSession = () => {
    setSession(null);
    setSessionStatus('idle');
    setSessionMsg('');
    setLiveResults(new Map());
    setFrameCount(0);
  };

  // Cleanup on unmount
  useEffect(() => () => { stopScanLoop(); stopWebcam(); }, [stopWebcam]);

  const presentCount = () => {
    let n = 0;
    liveResults.forEach(r => { if (r.decision === 'CONFIRMED_PRESENT' || r.decision === 'LATE') n++; });
    return n;
  };

  const liveArray = Array.from(liveResults.entries()).map(([id, r]) => ({ id, ...r }));

  // ═══════════════════════════════════════════════════════════════════════
  // ENROLL tab state
  // ═══════════════════════════════════════════════════════════════════════

  const enrollVideoRef    = useRef(null);
  const enrollStreamRef   = useRef(null);
  const [enrollStudentId, setEnrollStudentId] = useState('');
  const [enrollName,      setEnrollName]      = useState('');
  const [enrollCamOn,     setEnrollCamOn]     = useState(false);
  const [enrollCaptures,  setEnrollCaptures]  = useState([]);  // base64 strings
  const [enrollStatus,    setEnrollStatus]    = useState('');
  const [enrollLoading,   setEnrollLoading]   = useState(false);

  // ADM students for auto-fill
  const [admStudents, setAdmStudents] = useState([]);
  useEffect(() => {
    fetch('http://localhost:3001/api/students')
      .then(r => r.json())
      .then(d => setAdmStudents(d.data || d.students || []))
      .catch(() => {});
  }, []);

  const startEnrollCam = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
      enrollStreamRef.current = stream;
      if (enrollVideoRef.current) enrollVideoRef.current.srcObject = stream;
      setEnrollCamOn(true);
    } catch (err) {
      setEnrollStatus('Could not access webcam: ' + err.message);
    }
  };

  const stopEnrollCam = () => {
    if (enrollStreamRef.current) {
      enrollStreamRef.current.getTracks().forEach(t => t.stop());
      enrollStreamRef.current = null;
    }
    if (enrollVideoRef.current) enrollVideoRef.current.srcObject = null;
    setEnrollCamOn(false);
  };

  const captureEnrollFrame = () => {
    if (!enrollVideoRef.current) return;
    const frame = captureFrame(enrollVideoRef.current);
    setEnrollCaptures(prev => [...prev, frame]);
    setEnrollStatus(`${enrollCaptures.length + 1} photo(s) captured`);
  };

  const removeCapture = (idx) => setEnrollCaptures(prev => prev.filter((_, i) => i !== idx));

  const submitEnroll = async () => {
    if (!enrollStudentId.trim()) { setEnrollStatus('Student ID is required.'); return; }
    if (enrollCaptures.length === 0) { setEnrollStatus('Capture at least one photo first.'); return; }
    setEnrollLoading(true);
    setEnrollStatus('Registering face(s)…');

    let successCount = 0;
    let lastError    = '';

    for (const img of enrollCaptures) {
      try {
        const data = await apiFetch(`/students/${encodeURIComponent(enrollStudentId.trim())}/enroll`, {
          method: 'POST',
          body  : JSON.stringify({ image: img, name: enrollName || enrollStudentId }),
        });
        if (data.enrolled || data.student_id || data.detail?.includes('enrolled') || data.message?.includes('enrolled')) {
          successCount++;
        } else {
          lastError = data.detail || data.message || JSON.stringify(data);
        }
      } catch (err) {
        lastError = err.message;
      }
    }

    setEnrollLoading(false);
    if (successCount > 0) {
      setEnrollStatus(`✓ Enrolled ${successCount} photo(s) for ${enrollStudentId}`);
      setEnrollCaptures([]);
      refreshEnrolled();
    } else {
      setEnrollStatus('Enrollment failed: ' + lastError);
    }
  };

  const removeStudent = async (sid) => {
    if (!confirm(`Remove face data for ${sid}?`)) return;
    await apiFetch(`/students/${encodeURIComponent(sid)}`, { method: 'DELETE' });
    refreshEnrolled();
  };

  // ── ADM student picker for enroll ───────────────────────────────────────
  const handleAdmStudentPick = (e) => {
    const s = admStudents.find(x => x.studentId === e.target.value);
    if (s) { setEnrollStudentId(s.studentId); setEnrollName(s.name); }
  };

  // ═══════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════

  return (
    <div className="p-4 md:p-6 space-y-5 text-white min-h-screen"
         style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)' }}>

      {/* ── Header ── */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <span className="text-2xl">📸</span> Face Attendance
          </h1>
          <p className="text-slate-400 text-sm mt-0.5">
            AI-powered attendance using the Face Detection Model (ArcFace + SCRFD)
          </p>
        </div>

        {/* Service health pill */}
        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border ${
          health === 'ok'    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' :
          health === 'warn'  ? 'bg-amber-500/15   text-amber-300   border-amber-500/30'  :
          health === 'error' ? 'bg-red-500/15     text-red-300     border-red-500/30'    :
                               'bg-slate-500/15   text-slate-400   border-slate-500/20'
        }`}>
          <span className={`w-2 h-2 rounded-full ${
            health === 'ok'    ? 'bg-emerald-400 animate-pulse' :
            health === 'warn'  ? 'bg-amber-400'                 :
            health === 'error' ? 'bg-red-400'                   : 'bg-slate-500'
          }`} />
          {health === null    ? 'Checking service…' :
           health === 'ok'    ? 'AI Model Ready'    :
           health === 'warn'  ? 'AI Model Starting' : 'AI Model Offline'}
        </div>
      </div>

      {health === 'error' && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 text-red-300 text-sm">
          <strong>Face Detection Model is not running.</strong><br />
          In a new terminal, activate the venv and run:<br />
          <code className="block mt-1 bg-black/30 rounded px-3 py-1.5 text-xs font-mono select-all">
            cd "C:\Users\ACER\OneDrive\Desktop\Projects\Face_detection_Model" &amp;&amp; venv\Scripts\activate &amp;&amp; uvicorn backend.app.main:app --port 8000 --reload
          </code>
          Then refresh this page.
        </div>
      )}

      {/* ── Tabs ── */}
      <div className="flex gap-1 bg-slate-800/60 border border-white/10 rounded-xl p-1 w-fit">
        {[['session', '🎥 Attendance Session'], ['enroll', '👤 Enroll Faces']].map(([t, label]) => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              tab === t ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white hover:bg-white/8'
            }`}>
            {label}
          </button>
        ))}
      </div>

      {/* ════════════════════════════════════════════════
          SESSION TAB
      ════════════════════════════════════════════ */}
      {tab === 'session' && (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">

          {/* Left — config + webcam */}
          <div className="xl:col-span-3 space-y-4">

            {/* Config card */}
            {sessionStatus === 'idle' && (
              <div className="bg-slate-800/60 border border-white/10 rounded-2xl p-5 space-y-4">
                <h2 className="font-semibold text-slate-200 text-sm uppercase tracking-wider">Session Setup</h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Course *</label>
                    <select
                      value={sessionConfig.course}
                      onChange={e => setSessionConfig(p => ({ ...p, course: e.target.value }))}
                      className="w-full bg-slate-900/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="">— select course —</option>
                      {courses.map(c => (
                        <option key={c.id || c.name} value={c.name}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Date</label>
                    <input type="date" value={sessionConfig.date}
                      onChange={e => setSessionConfig(p => ({ ...p, date: e.target.value }))}
                      className="w-full bg-slate-900/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Start Time</label>
                    <input type="time" value={sessionConfig.start_time}
                      onChange={e => setSessionConfig(p => ({ ...p, start_time: e.target.value }))}
                      className="w-full bg-slate-900/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Late After (minutes)</label>
                    <input type="number" min={1} max={60} value={sessionConfig.late_after_minutes}
                      onChange={e => setSessionConfig(p => ({ ...p, late_after_minutes: e.target.value }))}
                      className="w-full bg-slate-900/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {sessionMsg && (
                  <p className="text-red-400 text-sm">{sessionMsg}</p>
                )}

                <button onClick={startSession} disabled={health === 'error'}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed rounded-xl font-semibold text-sm transition-all">
                  🎥 Start Face Attendance Session
                </button>
              </div>
            )}

            {/* Active session header */}
            {(sessionStatus === 'active' || sessionStatus === 'closing') && session && (
              <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4 flex items-center justify-between flex-wrap gap-3">
                <div>
                  <p className="text-emerald-300 font-semibold text-sm">
                    🟢 Session Active — {session.class_name || sessionConfig.course}
                  </p>
                  <p className="text-slate-400 text-xs mt-0.5">
                    {session.session_id || session.id} · {session.date || sessionConfig.date} · Start {session.start_time || sessionConfig.start_time}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-400">
                    {scanning ? '⟳ Scanning…' : `Frames: ${frameCount}`}
                  </span>
                  <button onClick={endSession} disabled={sessionStatus === 'closing'}
                    className="px-4 py-2 bg-red-600/80 hover:bg-red-600 disabled:opacity-50 rounded-lg text-sm font-semibold transition-all">
                    ⏹ End Session
                  </button>
                </div>
              </div>
            )}

            {/* Closed session banner */}
            {sessionStatus === 'closed' && (
              <div className="bg-slate-700/60 border border-white/10 rounded-2xl p-4 flex items-center justify-between flex-wrap gap-3">
                <div>
                  <p className="text-slate-300 font-semibold text-sm">Session Closed</p>
                  <p className="text-slate-400 text-xs mt-0.5">{sessionMsg}</p>
                </div>
                <button onClick={resetSession}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-semibold transition-all">
                  + New Session
                </button>
              </div>
            )}

            {/* Webcam view */}
            {(sessionStatus === 'active' || sessionStatus === 'closing') && (
              <div className="relative bg-black rounded-2xl overflow-hidden border border-white/10">
                <video ref={videoRef} autoPlay muted playsInline
                  className="w-full max-h-[380px] object-cover" />

                {/* scanning pulse ring */}
                {scanning && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-20 h-20 rounded-full border-4 border-blue-400 animate-ping opacity-40" />
                  </div>
                )}

                {/* corner label */}
                <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-sm px-3 py-1 rounded-full text-xs text-white font-medium">
                  {scanning ? '⟳ Recognising…' : '● Live'}
                </div>
              </div>
            )}
          </div>

          {/* Right — present list */}
          <div className="xl:col-span-2 space-y-4">
            <div className="bg-slate-800/60 border border-white/10 rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-slate-200 text-sm">
                  Live Detections
                </h2>
                <span className="bg-blue-600/20 text-blue-300 border border-blue-500/30 rounded-full px-2.5 py-0.5 text-xs font-bold">
                  {liveArray.length} detected · {presentCount()} confirmed
                </span>
              </div>

              {liveArray.length === 0 ? (
                <div className="text-center text-slate-500 text-sm py-10">
                  {sessionStatus === 'active'
                    ? 'Waiting for faces to appear in frame…'
                    : 'Start a session to begin scanning.'}
                </div>
              ) : (
                <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1
                  [&::-webkit-scrollbar]:w-1
                  [&::-webkit-scrollbar-thumb]:bg-white/10
                  [&::-webkit-scrollbar-thumb]:rounded-full">
                  {liveArray.map(r => (
                    <div key={r.id}
                      className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition-all ${
                        r.decision === 'CONFIRMED_PRESENT' || r.decision === 'LATE'
                          ? 'bg-emerald-500/8 border-emerald-500/20'
                          : r.decision === 'OBSERVING'
                          ? 'bg-blue-500/8 border-blue-500/15'
                          : 'bg-white/4 border-white/8'
                      }`}>
                      {/* Avatar */}
                      <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-500 to-violet-500 flex items-center justify-center text-white font-bold text-sm shrink-0">
                        {(r.name || r.id).charAt(0).toUpperCase()}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-white text-sm font-medium truncate">{r.name || r.id}</p>
                        <p className="text-slate-400 text-xs truncate">{r.id}</p>
                        {r.similarity != null && (
                          <div className="mt-1 flex items-center gap-1.5">
                            <div className="flex-1 h-1 bg-slate-700 rounded-full overflow-hidden">
                              <div className="h-full bg-blue-400 rounded-full transition-all"
                                style={{ width: `${Math.max(0, Math.min(100, r.similarity * 100))}%` }} />
                            </div>
                            <span className="text-[10px] text-slate-500 shrink-0">
                              {(r.similarity * 100).toFixed(0)}%
                            </span>
                          </div>
                        )}
                        {r.decision === 'OBSERVING' && r.count != null && (
                          <p className="text-blue-400 text-[10px] mt-0.5">
                            Confirming {r.count}/{r.required}…
                          </p>
                        )}
                        {r.admWritten && (
                          <p className="text-emerald-400 text-[10px] mt-0.5">✓ Written to ADM attendance</p>
                        )}
                      </div>

                      <StatusBadge status={r.decision} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Enrolled students quick-view */}
            <div className="bg-slate-800/60 border border-white/10 rounded-2xl p-4">
              <h2 className="font-semibold text-slate-200 text-sm mb-3">
                Face-Enrolled Students ({enrolled.length})
              </h2>
              {enrolled.length === 0 ? (
                <p className="text-slate-500 text-xs text-center py-4">
                  No students enrolled yet. Use the Enroll Faces tab.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1
                  [&::-webkit-scrollbar]:w-1
                  [&::-webkit-scrollbar-thumb]:bg-white/10
                  [&::-webkit-scrollbar-thumb]:rounded-full">
                  {enrolled.map(s => (
                    <div key={s.student_id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-slate-300 truncate">{s.name || s.student_id}</span>
                      <span className="text-slate-500 text-xs shrink-0">{s.student_id}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════
          ENROLL TAB
      ════════════════════════════════════════════ */}
      {tab === 'enroll' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">

          {/* Left — capture */}
          <div className="bg-slate-800/60 border border-white/10 rounded-2xl p-5 space-y-4">
            <h2 className="font-semibold text-slate-200 text-sm uppercase tracking-wider">Register Face</h2>

            {/* ADM student picker */}
            <div>
              <label className="block text-xs text-slate-400 mb-1">Pick from ADM Students</label>
              <select onChange={handleAdmStudentPick} defaultValue=""
                className="w-full bg-slate-900/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500">
                <option value="">— select student —</option>
                {admStudents.map(s => (
                  <option key={s.studentId} value={s.studentId}>{s.name} ({s.studentId})</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Student ID *</label>
                <input value={enrollStudentId}
                  onChange={e => setEnrollStudentId(e.target.value)}
                  placeholder="e.g. S1001"
                  className="w-full bg-slate-900/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Student Name</label>
                <input value={enrollName}
                  onChange={e => setEnrollName(e.target.value)}
                  placeholder="Full name"
                  className="w-full bg-slate-900/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Webcam preview */}
            <div className="relative bg-black rounded-xl overflow-hidden border border-white/10 aspect-video">
              <video ref={enrollVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
              {!enrollCamOn && (
                <div className="absolute inset-0 flex items-center justify-center text-slate-500">
                  <span className="text-4xl">📷</span>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              {!enrollCamOn ? (
                <button onClick={startEnrollCam}
                  className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-semibold transition-all">
                  📷 Open Camera
                </button>
              ) : (
                <>
                  <button onClick={captureEnrollFrame}
                    className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-lg text-sm font-semibold transition-all">
                    📸 Capture Photo
                  </button>
                  <button onClick={stopEnrollCam}
                    className="px-4 py-2 bg-slate-600 hover:bg-slate-500 rounded-lg text-sm transition-all">
                    Stop
                  </button>
                </>
              )}
            </div>

            {/* Captured thumbnails */}
            {enrollCaptures.length > 0 && (
              <div>
                <p className="text-xs text-slate-400 mb-2">{enrollCaptures.length} photo(s) captured (more = better accuracy)</p>
                <div className="flex flex-wrap gap-2">
                  {enrollCaptures.map((img, i) => (
                    <div key={i} className="relative group">
                      <img src={img} alt={`Capture ${i+1}`}
                        className="w-16 h-16 object-cover rounded-lg border border-white/15" />
                      <button onClick={() => removeCapture(i)}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 rounded-full text-white text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all">
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {enrollStatus && (
              <p className={`text-sm ${enrollStatus.startsWith('✓') ? 'text-emerald-400' : enrollStatus.startsWith('Could') || enrollStatus.startsWith('Enrollment') ? 'text-red-400' : 'text-slate-300'}`}>
                {enrollStatus}
              </p>
            )}

            <button onClick={submitEnroll} disabled={enrollLoading}
              className="w-full py-2.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 rounded-xl font-semibold text-sm transition-all">
              {enrollLoading ? 'Registering…' : '✓ Register Face'}
            </button>
          </div>

          {/* Right — enrolled list */}
          <div className="bg-slate-800/60 border border-white/10 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-slate-200 text-sm uppercase tracking-wider">
                Enrolled Students ({enrolled.length})
              </h2>
              <button onClick={refreshEnrolled}
                className="text-xs text-slate-400 hover:text-white transition-colors px-2 py-1 rounded-lg hover:bg-white/8">
                ↻ Refresh
              </button>
            </div>

            {enrolled.length === 0 ? (
              <div className="text-center text-slate-500 text-sm py-16">
                No students face-enrolled yet.<br />
                <span className="text-xs">Use the form on the left to register a student's face.</span>
              </div>
            ) : (
              <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1
                [&::-webkit-scrollbar]:w-1
                [&::-webkit-scrollbar-thumb]:bg-white/10
                [&::-webkit-scrollbar-thumb]:rounded-full">
                {enrolled.map(s => (
                  <div key={s.student_id}
                    className="flex items-center gap-3 p-3 bg-white/4 border border-white/8 rounded-xl hover:bg-white/6 transition-all group">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center text-white font-bold text-sm shrink-0">
                      {(s.name || s.student_id).charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm font-medium truncate">{s.name || '—'}</p>
                      <p className="text-slate-400 text-xs">{s.student_id}</p>
                    </div>
                    <span className="text-slate-500 text-xs shrink-0">{s.embedding_count ?? s.enrolled ? '✓' : ''} enrolled</span>
                    <button onClick={() => removeStudent(s.student_id)}
                      className="opacity-0 group-hover:opacity-100 transition-all px-2.5 py-1 bg-red-500/15 hover:bg-red-500/30 text-red-400 rounded-lg text-xs">
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── How it works footer ── */}
      <details className="bg-slate-800/40 border border-white/8 rounded-xl">
        <summary className="px-4 py-3 text-sm text-slate-400 cursor-pointer hover:text-white select-none">
          ℹ️ How Face Attendance Works
        </summary>
        <div className="px-4 pb-4 pt-2 text-xs text-slate-400 space-y-1.5 leading-relaxed">
          <p><strong className="text-slate-300">Detection model:</strong> SCRFD (det_500m.onnx) detects face bounding boxes in every frame.</p>
          <p><strong className="text-slate-300">Recognition model:</strong> ArcFace (w600k_mbf.onnx) produces a 512-dimensional embedding per face and matches it against enrolled students using cosine similarity.</p>
          <p><strong className="text-slate-300">Confirmation debounce:</strong> A student must be recognised in 3 consecutive frames within 5 seconds before attendance is committed — single-frame false positives are ignored.</p>
          <p><strong className="text-slate-300">Present vs Late:</strong> Determined by comparison against the session start time and the configured late-after threshold.</p>
          <p><strong className="text-slate-300">ADM sync:</strong> Every confirmed face recognition event is written to the ADM attendance table using the same schema as manual attendance — it appears in the Attendance page and reports immediately.</p>
          <p><strong className="text-slate-300">Threshold:</strong> Default cosine similarity threshold is 0.35. Calibrate using <code>python ai_evaluate.py</code> in the Face Detection Model project.</p>
        </div>
      </details>
    </div>
  );
}
