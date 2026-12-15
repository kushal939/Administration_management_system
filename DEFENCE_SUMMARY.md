# E-MIKHA Administration Management System
## Complete Final-Year Project Defence Summary
**B.Tech.Ed.IT | Aspire College, Kathmandu University**

---

## 1. PROJECT OVERVIEW

### What is E-MIKHA?

E-MIKHA is a full-stack, role-based Administration Management System designed for educational institutions. It digitises the entire academic administrative workflow — student records, attendance, marks, fees, assignments, and notices — into a single web-based platform.

The core technical contribution of this project is a **Computer Vision-Based Face Recognition Attendance System** that uses two deep learning models (SCRFD for face detection and ArcFace for face recognition) to automatically mark student attendance from a live webcam feed. The face recognition system is built as an independent Python microservice that integrates with the E-MIKHA platform through a REST API bridge.

### What Problem Does It Solve?

Traditional attendance systems in Nepali colleges face four main problems:

1. **Proxy attendance fraud** — Students mark absent friends as present on paper registers.
2. **Manual data entry errors** — Handwritten registers are misread, lost, or tampered with.
3. **No real-time visibility** — Administration cannot see attendance data until registers are manually compiled.
4. **No early warning** — There is no mechanism to identify students at risk of academic failure before exams.

E-MIKHA addresses the first three with automated face recognition attendance that is physically impossible to proxy and real-time digital records accessible to all roles.

### Main Purpose

To build a production-ready, role-based college administration platform with an integrated AI face attendance system where confirmed face recognitions are written directly into the same attendance database used by manual attendance — making both systems work together seamlessly.

---

## 2. PROBLEM STATEMENT

### Problems with Traditional Attendance Systems

| Problem | Detail |
|---|---|
| Proxy attendance | A student can ask a friend to call their name or sign for them |
| Manual data entry | Teachers spend 5–10 minutes per class taking attendance on paper |
| No consolidated view | Each teacher maintains a separate register; admin cannot see real-time data |
| Data loss risk | Paper registers can be lost, damaged, or altered |
| Late reporting | Attendance percentages are calculated only at end of term |
| No duplicate prevention | Clerical errors can create multiple records for the same student |

### Why Face Recognition Attendance Is Needed

A face recognition system removes the human element from attendance marking. The student must physically appear in front of the camera. No proxy is possible because the system matches a 512-dimensional mathematical representation of the student's unique facial geometry — not their name or student ID card. The system also applies a confirmation debounce (3 matches in 5 seconds) so a single accidental frame match cannot mark attendance.

---

## 3. PROJECT OBJECTIVES

### General Objective

To design and implement a web-based Administration Management System with an integrated computer vision attendance system that uses SCRFD face detection and ArcFace face recognition to automatically record student attendance.

### Specific Objectives

1. Build a full-stack web application with four role-based user interfaces (Admin, Principal, Teacher, Student).
2. Implement a real-time face detection pipeline using the SCRFD ONNX model.
3. Implement a face recognition pipeline using the ArcFace w600k_mbf ONNX model with 512-dimensional embeddings.
4. Implement a 5-point facial landmark alignment algorithm (similarity transform) to normalise face crops before recognition.
5. Implement an attendance confirmation engine with configurable debounce (required confirmations, time window, late threshold).
6. Build a REST API bridge between the Python face recognition service and the Node.js E-MIKHA backend.
7. Ensure confirmed face attendance records are written to the same SQLite database used by manual attendance.
8. Implement duplicate prevention at both the application level and database level.
9. Build an identity mapping system that links AI-enrolled student IDs to E-MIKHA student IDs.
10. Provide a web interface for teachers to enrol student faces and run live attendance sessions.

---

## 4. TECHNOLOGIES USED

### Programming Languages

| Language | Purpose in this project |
|---|---|
| **Python 3.11** | AI face recognition service, attendance engine, face enrolment, all tests |
| **JavaScript (Node.js)** | E-MIKHA backend REST API, database operations, bridge route |
| **JavaScript (React)** | Frontend web application, all user interfaces |

### Frontend Technologies

| Technology | Version | Purpose |
|---|---|---|
| **React** | 18.2.0 | Component-based UI library. Each page (Attendance, Students, FaceAttendance, etc.) is a React component. |
| **Vite** | 5.4.21 | Build tool and development server. Serves the React app on port 5173. |
| **Tailwind CSS** | 3.3.6 | Utility-first CSS framework. All UI styling is done with Tailwind classes — no separate CSS files. |
| **React Router v6** | 6.20.0 | Client-side routing. Handles navigation between /dashboard/attendance, /dashboard/face-attendance, etc. |
| **Chart.js + react-chartjs-2** | 4.5.1 / 5.3.1 | Bar charts and pie charts in the Analytics and Reports pages. |

### Backend Technologies

| Technology | Version | Purpose |
|---|---|---|
| **Node.js + Express.js** | 4.22.1 | Main E-MIKHA API server on port 3001. Handles 60+ REST endpoints for all modules. |
| **SQLite3** | 5.1.6 | The main E-MIKHA relational database. Stores students, attendance, marks, fees, etc. |
| **bcryptjs** | 2.4.3 | Password hashing for user authentication. |
| **Multer** | 2.0.2 | Handles file uploads (OCR document images). |
| **Tesseract.js** | 7.0.0 | OCR (Optical Character Recognition) for processing uploaded marksheet images. |
| **FastAPI + Uvicorn** | 0.115.5 / 0.32.1 | Python web framework for the face recognition microservice (port 8000). |

### AI and Computer Vision Libraries

| Library | Version | Purpose |
|---|---|---|
| **ONNX Runtime** | 1.19.2 | Runs both SCRFD and ArcFace ONNX models on CPU without needing a GPU. |
| **OpenCV (cv2)** | 4.10.0.84 | Webcam capture, image decoding, frame resizing, bounding box drawing, NMS (Non-Maximum Suppression). |
| **NumPy** | 1.26.4 | Matrix operations for embedding comparison (cosine similarity is a dot product of two numpy arrays). Pinned to 1.x for dlib compatibility. |
| **face_recognition / dlib** | 1.3.0 / 19.24.1 | Baseline pipeline (Milestone 1–3). 128-d dlib embeddings. Used in the early development phase. |
| **requests** | 2.31.0 | HTTP client used in the Python bridge (emikha_bridge.py) to POST confirmed attendance to E-MIKHA. |

### Databases

| Database | Location | Purpose |
|---|---|---|
| **SQLite (database.sqlite)** | backend/database.sqlite | Main E-MIKHA relational database. All student, attendance, marks, fees data. |
| **SQLite (attendance.db)** | Face_detection_Model/data/attendance.db | AI session database. Stores face recognition sessions and confirmed attendance records before they are synced to E-MIKHA. |
| **JSON (ai_students.json)** | Face_detection_Model/data/ai_students.json | AI face embedding database. Stores 512-d ArcFace embeddings per enrolled student. |

---

## 5. AI MODELS USED

### Model 1 — SCRFD Face Detector

| Property | Value |
|---|---|
| **Full name** | Sample and Computation Redistributed Face Detector |
| **File** | models/det_500m.onnx |
| **File size** | 2.5 MB |
| **Input size** | 640 × 640 pixels |
| **Output** | Bounding boxes [x1, y1, x2, y2], confidence scores, 5 facial landmarks |
| **Detection scales** | 3 FPN strides: 8 (small faces), 16 (medium), 32 (large) |
| **Confidence threshold** | 0.5 (configurable) |
| **NMS threshold** | 0.4 (removes overlapping duplicate boxes) |
| **Runtime** | ONNX Runtime, CPU only |
| **Inference speed** | ~10ms per frame on CPU (measured in this project) |
| **Source** | Pre-trained by InsightFace team on WIDER FACE dataset. Not trained by this project. |

**What it does in this project:** Receives a webcam frame every 2 seconds. Detects the location of every face in the frame and returns a bounding box and 5 landmark points (left eye, right eye, nose tip, left mouth corner, right mouth corner) for each face.

### Model 2 — ArcFace Face Recognition Model

| Property | Value |
|---|---|
| **Full name** | ArcFace with MobileFaceNet backbone |
| **File** | models/w600k_mbf.onnx |
| **File size** | 13.6 MB |
| **Input** | 112 × 112 RGB face crop, normalised to [−1, 1] |
| **Output** | 512-dimensional L2-normalised face embedding |
| **Comparison method** | Cosine similarity (= dot product of two L2-normalised vectors) |
| **Recognition threshold** | 0.35 (similarity ≥ 0.35 → matched; < 0.35 → Unknown) |
| **Runtime** | ONNX Runtime, CPU only |
| **Inference speed** | ~10ms per face crop on CPU (measured in this project) |
| **Training dataset** | WebFace600K (600,000 identities). Not trained by this project. |

**What it does in this project:** Takes a 112×112 aligned face crop and produces a 512-number mathematical summary of that face. This embedding is compared against stored embeddings using cosine similarity. During enrolment, multiple embeddings are collected and averaged into one stable embedding.

**Why 512-d and not 128-d:** The ArcFace model produces 512-dimensional embeddings because it was trained with the ArcFace loss on a larger dataset. These are mathematically incompatible with the 128-d dlib embeddings (different model, different training, different mathematical space). They cannot be mixed or compared.

### Model 3 — Haar Cascade + dlib Baseline (Milestones 1–3)

| Property | Value |
|---|---|
| **Haar Cascade** | OpenCV's haarcascade_frontalface_default.xml — classical face detector |
| **dlib model** | face_recognition library — 128-d embeddings, Euclidean distance |
| **Status** | Fully implemented as baseline. Superseded by SCRFD + ArcFace pipeline. Files: face_detection.py, face_register.py, face_recognize.py |

---

## 6. SYSTEM ARCHITECTURE

### Overall Architecture

The system consists of three independently running services:

```
┌────────────────────────────────────────────────────────────┐
│          Browser  —  React SPA  (Vite, port 5173)         │
│  Pages: FaceAttendance, Attendance, Students, Marks, etc.  │
└────────────────┬───────────────────────────────────────────┘
                 │  HTTP REST API (JSON)
┌────────────────▼───────────────────────────────────────────┐
│       E-MIKHA Node.js + Express Backend  (port 3001)       │
│  60+ routes · SQLite database · Tesseract OCR               │
│  Bridge route: /api/face-attendance  (proxy to port 8000)   │
│  AI route:     /api/ai-attendance    (receives push events)│
└────────────────┬───────────────────────────────────────────┘
                 │  HTTP REST (internal, same machine)
┌────────────────▼───────────────────────────────────────────┐
│    Face Recognition Microservice  FastAPI  (port 8000)      │
│  SCRFD detector · ArcFace model · AttendanceEngine          │
│  SQLite (attendance.db) · JSON (ai_students.json)          │
│  Endpoints: /api/recognize-frame                            │
│             /api/students/{id}/enroll                       │
│             /api/sessions  /api/sessions/{id}/close         │
│             /api/v1/integration/attendance/events           │
└─────────────────────────────────────────────────────────────┘
```

### Communication Between AI System and E-MIKHA

There are two integration paths:

**Path 1 — Live attendance (teacher-initiated, via browser):**
The teacher opens the Face Attendance page in the browser. The browser sends a webcam frame to the Node.js bridge (`POST /api/face-attendance/sessions/:id/recognize`). The Node.js bridge forwards the base64 frame to the FastAPI service (`POST /api/recognize-frame`). FastAPI returns recognised faces. The bridge then submits each face to the confirmation engine (`POST /api/v1/integration/attendance/events`). On `CONFIRMED_PRESENT`, the bridge writes directly to the E-MIKHA SQLite attendance table.

**Path 2 — Push from FastAPI to E-MIKHA (after confirmation):**
When the FastAPI integration service confirms a student, it also calls the E-MIKHA `/api/ai-attendance` endpoint (via `emikha_bridge.py`) using an API key (`X-API-Key: AI_ATTENDANCE_SECRET_KEY_2024`). E-MIKHA looks up the identity mapping table to resolve the AI student ID to an E-MIKHA student ID and writes the record.

### Flow: Webcam → Attendance Database

```
Step 1:  Browser captures webcam frame every 2 seconds (JPEG, base64)
Step 2:  POST to Node.js bridge /api/face-attendance/sessions/:id/recognize
Step 3:  Bridge POSTs base64 frame to FastAPI /api/recognize-frame
Step 4:  FastAPI decodes base64 → BGR image (OpenCV)
Step 5:  SCRFD detects faces → bounding boxes + 5 landmarks per face
Step 6:  face_align.align_face_5pt() warps each face to 112×112 canonical space
Step 7:  ArcFace model generates 512-d L2-normalised embedding per face
Step 8:  Cosine similarity computed against all enrolled embeddings (NumPy dot product)
Step 9:  If similarity ≥ 0.35 → matched; else → Unknown
Step 10: Result returned to bridge {student_id, similarity, recognized, location}
Step 11: Bridge POSTs to /api/v1/integration/attendance/events (per face)
Step 12: AttendanceEngine checks confirmation count (3 required in 5 seconds)
Step 13: On CONFIRMED_PRESENT: INSERT into E-MIKHA attendance table (upsert)
Step 14: Bridge returns all face decisions to browser for live overlay display
```

---

## 7. FACE RECOGNITION WORKFLOW

### Step 1 — Webcam Capture
The browser uses `navigator.mediaDevices.getUserMedia()` to access the webcam. Every 2 seconds, a frame is drawn onto a hidden `<canvas>` element and exported as a base64-encoded JPEG using `canvas.toDataURL('image/jpeg', 0.7)`. This base64 string is sent to the Node.js bridge.

### Step 2 — Face Detection (SCRFD)
The FastAPI `recognize_frame` endpoint decodes the base64 string using `cv2.imdecode()`. The SCRFDDetector preprocesses the frame: resize to 640×640, convert BGR→RGB, normalise to `[-1, 1]`, transpose to NCHW. The ONNX model runs inference and outputs 9 tensors (3 strides × score + bbox + keypoints). The postprocessor decodes the anchor-relative offsets back to pixel coordinates and applies Non-Maximum Suppression to remove duplicate overlapping boxes. Each surviving detection has a bounding box `[x1, y1, x2, y2]`, a confidence score, and 5 landmark coordinates.

### Step 3 — Face Alignment (5-Point Similarity Transform)
Implemented in `face_align.py`. The 5 SCRFD landmark points (left eye, right eye, nose tip, left mouth corner, right mouth corner) are mapped to a fixed reference template — the standard ArcFace 112×112 canonical positions derived from the InsightFace/RetinaFace paper. `cv2.estimateAffinePartial2D()` computes a similarity transform (rotation + uniform scale + translation, no shear) that warps the face to match the template. `cv2.warpAffine()` applies the transform to produce the 112×112 aligned face chip. If landmarks are unavailable or the transform fails, the code falls back to a padded bounding-box crop.

**Why alignment matters:** ArcFace was trained on aligned faces. Without alignment, the same person photographed at slightly different angles produces significantly different embeddings, reducing cosine similarity and increasing false rejections.

### Step 4 — Feature Extraction (ArcFace Embedding)
The 112×112 BGR face chip is processed by `ArcFaceModel.get_embedding()`. It converts BGR→RGB, normalises pixel values to `[-1, 1]` (the same preprocessing used during ArcFace training), transposes to NCHW batch format, and runs ONNX inference. The raw output is a 512-dimensional vector which is then L2-normalised (divided by its own magnitude). This normalisation means cosine similarity is simply a dot product: `similarity = numpy.dot(embedding_A, embedding_B)`.

### Step 5 — Face Matching (Cosine Similarity)
`AIRecognizer.recognize()` loads all enrolled student embeddings into a NumPy matrix of shape `(N, 512)`. A single matrix-vector multiplication `matrix.dot(query_embedding)` computes cosine similarity against all N students simultaneously in under 1ms. The student with the highest similarity is the candidate match.

### Step 6 — Identity Validation (Threshold)
If the best similarity score is ≥ 0.35, the student is considered matched and their `student_id` and `name` are returned. If the score is < 0.35, the face is returned as `Unknown` with no student ID. The 0.35 threshold was chosen based on ArcFace documentation as a conservative starting point (same-person webcam scores typically range 0.35–0.75; different-person scores typically range −0.2 to 0.3).

### Step 7 — Attendance Confirmation (Debounce Engine)
`AttendanceEngine.observe()` maintains an in-memory counter per student per session. Each matched recognition increments the counter. If the student is not seen for more than 5 seconds (`RECOGNITION_WINDOW_SECONDS`), the counter resets to zero. When the counter reaches 3 (`REQUIRED_CONFIRMATIONS`), the decision changes to `CONFIRMED_PRESENT`. This prevents a single-frame false positive from recording attendance.

The engine also determines **Present vs Late**: if the confirmation timestamp is within `LATE_AFTER_MINUTES` of the session start time, the status is `PRESENT`; otherwise it is `LATE`.

### Step 8 — Attendance Recording
On `CONFIRMED_PRESENT`, two writes happen:
1. The FastAPI service inserts a record into `attendance.db` (the AI session database).
2. The Node.js bridge inserts a record into the E-MIKHA `attendance` table using an `INSERT … ON CONFLICT(studentId, course, date) DO UPDATE SET status = excluded.status` upsert — the same atomic operation used by manual attendance.

---

## 8. E-MIKHA INTEGRATION

### AI Backend (FastAPI, port 8000)

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/health` | GET | Reports SCRFD, ArcFace, and DB readiness |
| `/api/students` | GET | Lists all face-enrolled students |
| `/api/students` | POST | Creates a student record (before enrolment) |
| `/api/students/{id}/enroll` | POST | Enrolls a student from an uploaded image |
| `/api/students/{id}` | DELETE | Removes a student's face data |
| `/api/sessions` | POST | Creates a new attendance session |
| `/api/sessions` | GET | Lists all sessions |
| `/api/sessions/{id}/close` | POST | Closes an active session |
| `/api/attendance/{session_id}` | GET | Returns records for a session |
| `/api/recognize-frame` | POST | Detects + recognises faces in a base64 frame |
| `/api/v1/integration/attendance/events` | POST | Runs confirmation engine for one face event |

### E-MIKHA Backend Bridge (Node.js, port 3001)

The bridge route `backend/routes/faceAttendance.js` is mounted at `/api/face-attendance` and provides:

| Endpoint | Purpose |
|---|---|
| `GET /health` | Checks if FastAPI service is reachable |
| `GET /students` | Proxies to FastAPI student list |
| `POST /students/:id/enroll` | Converts base64 to multipart and proxies to FastAPI |
| `DELETE /students/:id` | Proxies delete to FastAPI |
| `POST /sessions` | Creates session in FastAPI |
| `GET /sessions` | Lists sessions from FastAPI |
| `POST /sessions/:id/close` | Closes session in FastAPI |
| `POST /sessions/:id/recognize` | Main endpoint: sends frame to FastAPI, runs engine, writes ADM attendance |
| `GET /sessions/:id/records` | Returns attendance records for a session |

### Identity Mapping

There are two student ID systems:
- **AI student ID** — the ID used when enrolling a student's face (e.g. `CS00k1`, `STUCS24K01`)
- **E-MIKHA student ID** — the ID in the main `students` table (e.g. `STUCS24K01`)

If the teacher uses the same ADM student ID when enrolling a face, the two systems sync automatically — no separate mapping is needed. For cases where IDs differ, the `ai_identity_mapping` table in E-MIKHA maps `ai_student_id → emikha_student_id`. The `/api/ai-attendance` route uses this table when receiving push events from the FastAPI bridge.

### Attendance Recording Process (Step by Step)

1. Teacher opens E-MIKHA → Face Attendance page.
2. Teacher selects course and clicks "Start Session."
3. E-MIKHA bridge calls `POST /api/face-attendance/sessions` → FastAPI creates a session in `attendance.db`.
4. Webcam activates. Every 2 seconds, a frame is captured and sent to `POST /api/face-attendance/sessions/:id/recognize`.
5. Node.js bridge calls FastAPI `POST /api/recognize-frame` → SCRFD + ArcFace → returns `[{student_id, similarity, recognized}]`.
6. Bridge calls FastAPI `POST /api/v1/integration/attendance/events` for each recognised face.
7. AttendanceEngine tracks confirmation counts. At 3 confirmations: `CONFIRMED_PRESENT`.
8. Bridge executes: `INSERT INTO attendance (studentId, course, date, status) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET status = excluded.status` in E-MIKHA SQLite.
9. Frontend live overlay updates to show the student as Present.
10. Teacher clicks "End Session" → FastAPI session is closed. All attendance already written.

---

## 9. DATABASE DESIGN

### Important Tables in E-MIKHA (database.sqlite)

**users** — Login credentials for all roles.
- `id, email (UNIQUE), password (bcrypt hash), role (admin/teacher/student/principal)`

**students** — All student records.
- `id, studentId (UNIQUE), name, email, department, year, batch_id, current_semester, enrollment_status, roll_number`

**attendance** — All attendance records (both manual and face-based).
- `id, studentId, course, date (YYYY-MM-DD), status (present/absent/late/excused), created_at`
- **UNIQUE(studentId, course, date)** — prevents any duplicate attendance at the database level.

**ai_identity_mapping** — Links AI student IDs to E-MIKHA student IDs.
- `id, ai_student_id, emikha_student_id, created_at`

**batches, batch_semesters, batch_semester_students** — ERP batch management system tracking students through their entire academic lifecycle.

### Important Tables in AI Session Database (attendance.db)

**attendance_sessions** — One row per face attendance class period.
- `id, session_id (UNIQUE), class_name, date, start_time, end_time, late_after_minutes, status (active/closed)`

**attendance_records** — Confirmed face attendance events.
- `id, session_id, student_id, student_name, status (PRESENT/LATE), recognized_at, similarity_score, confirmation_count`
- **UNIQUE(session_id, student_id)** — one record per student per session, enforced at DB level.

### Purpose of Important Fields

- `similarity_score` — The ArcFace cosine similarity value at the moment of confirmation (0.0–1.0). Stored for audit.
- `confirmation_count` — How many consecutive recognitions were needed. Stored for transparency.
- `status` — `PRESENT` if confirmed within `late_after_minutes` of session start; `LATE` if confirmed after.
- `ON CONFLICT DO UPDATE` upsert — Ensures that re-running face attendance on the same day updates the status rather than creating a duplicate.

---

## 10. IMPLEMENTATION COMPLETED SO FAR

### ✅ Fully Completed

**E-MIKHA Web Application:**
- Full-stack web app with React frontend and Node.js backend
- Role-based access control for 4 roles: Admin, Principal, Teacher, Student
- Student management (CRUD, department/batch assignment, roll number)
- Manual attendance marking with Present/Absent/Late/Excused options, upsert deduplication, CSV export
- Marks entry and results computation
- Fee management with templates, bulk creation, payment history, instalments
- Assignment creation and tracking
- Notice board with priority levels
- Direct messaging between users
- Batch/ERP system (Batches → Semesters → Students → Promotions)
- OCR document processing using Tesseract.js
- Analytics and reports dashboard
- User management (create/edit/delete users)
- Profile with photo upload

**Face Recognition AI System (Face_detection_Model):**
- **Milestone 1:** Haar Cascade live face detection (`face_detection.py`)
- **Milestone 2:** dlib face registration, 128-d embedding (`face_register.py`)
- **Milestone 3:** dlib real-time recognition (`face_recognize.py`)
- **Milestone 3.5:** SCRFD ONNX face detector (`ai_face_detection.py`) — full implementation with FPN anchor decoding, NMS, landmark output
- **Milestone 5:** ArcFace face recognition (`ai_face_register.py`, `ai_face_recognize.py`, `ai_recognizer.py`) — 512-d embeddings, cosine similarity matching, multi-sample averaging during enrolment
- **Milestone 6:** Evaluation framework (`ai_evaluate.py`, `ai_evaluation_utils.py`) — FAR, FRR, EER metrics, threshold calibration
- **Milestone 7:** Attendance Engine (`attendance_engine.py`) — sessions, confirmation debounce, Present/Late, duplicate prevention, SQLite persistence
- **Milestone 8:** Classroom simulation and reliability testing (`classroom_benchmark.py`, `test_classroom.py`)
- **Milestone 9:** FastAPI REST backend (`backend/app/`) — 11 endpoints, Pydantic schemas, dependency injection, ONNX model lifecycle management
- **Milestone 10:** E-MIKHA integration layer (`emikha_bridge.py`, `integration.py`) — API key auth, identity mapping resolution, push-on-confirm architecture
- **Milestone 12.1:** 5-point similarity transform face alignment (`face_align.py`) — ArcFace canonical 112×112 alignment using SCRFD landmarks

**Integration Layer (connecting the two systems):**
- Node.js bridge route `faceAttendance.js` — 9 endpoints proxying between E-MIKHA and FastAPI
- New `POST /api/recognize-frame` endpoint added to FastAPI for base64 frame processing
- React `FaceAttendance.jsx` page — Session tab (webcam loop, live overlay, present list) and Enroll tab (ADM student picker, webcam capture, multi-photo registration)
- Sidebar navigation entry and router path `/dashboard/face-attendance` added for admin and teacher roles

### ⚠️ Partially Completed / On Hold

- **Sikhya Suchak (ML risk prediction)** — The FastAPI ML service and XGBoost model are built and run locally. Integration with the E-MIKHA UI exists. This module is currently ON HOLD and should not be presented as a completed feature of the core project.

### ❌ Not Implemented (Future Scope)

- CCTV / RTSP stream integration
- React dashboard milestone for the face model project (Milestone 11)
- Mobile application
- Email/SMS attendance notifications
- Automated threshold recalibration schedule

---

## 11. TESTING AND RESULTS

All testing evidence below is taken directly from the test files present in the project. No results are invented.

### Attendance Engine Tests (test_attendance.py) — 21 Tests

| Test | What was verified |
|---|---|
| Session creation | session_id, class_name, date, start_time all stored correctly in SQLite |
| Session activation | status = 'active' immediately after creation |
| OBSERVING state | 1 recognition → decision = OBSERVING, count = 1/3, 0 DB records |
| CONFIRMED_PRESENT | 3 recognitions → decision = CONFIRMED_PRESENT, 1 DB record |
| Present status | Arrival within late_after_minutes → status = PRESENT in DB |
| Late status | Arrival after late_after_minutes → status = LATE in DB |
| Duplicate prevention | 100 consecutive recognitions → exactly 1 DB record, final decision = ALREADY_PRESENT |
| Unknown rejection | 20 Unknown recognitions → 0 DB records, all decisions = UNKNOWN |
| matched=False rejection | matched=False faces → treated as UNKNOWN regardless of student_id value |
| Multiple students | S001 and S002 tracked independently → 2 separate DB records |
| Multiple sessions | Each session maintains its own independent records |
| Same student, 2 sessions | Student in Session A and Session B → 2 separate records with different session_id |
| Recognition window expiry | Counter resets to 1 after RECOGNITION_WINDOW_SECONDS expires |
| Confirmation reset | Partial count (3/5) resets after window expiry |
| Database persistence | Records survive DB close + reopen |
| Unique constraint | Direct duplicate INSERT into DB returns False, record count stays 1 |
| Invalid student ID | Empty string with matched=False → UNKNOWN |
| Similarity score storage | Stored similarity_score matches the value passed to observe() within 1e-4 |
| Session closing | status changes active → closed, end_time recorded; second close returns False |
| Regression check | All Milestone 1–6 modules still import without errors |

### Classroom Simulation Tests (test_classroom.py) — 40 Tests

40 headless tests covering multi-student simultaneous recognition scenarios, roster sizes of 5 and 10 synthetic students, database field validation (student_id, student_name, session_id, timestamps, PRESENT/LATE status), absence of duplicates, unknown-face rejection producing zero records, BenchmarkMetrics accumulator correctness, and pipeline reliability (configurable confirmation count, window, and late threshold).

### FastAPI Backend Tests (backend/tests/) — 49 Tests

49 tests using FastAPI TestClient covering all API endpoints — health, students CRUD and enrolment, session lifecycle (create/list/close), attendance records, dashboard summary, and the integration event endpoint. Tests run headless with temporary databases.

### Other Test Suites Present in the Project

- `test_recognition.py` — 22 tests covering the dlib baseline milestones (1–3)
- `test_ai_detection.py` — 21 tests covering the SCRFD detector
- `test_ai_recognition.py` — 34 tests covering the ArcFace pipeline
- `test_ai_evaluate.py` — 36 tests covering the FAR/FRR/EER metrics engine
- `test_emikha_integration.py` — integration tests for the E-MIKHA bridge
- `test_m11_api_bridge.py`, `test_m11_session_attach.py`, `test_m12_alignment.py`, `test_m12_dataset.py`, `test_m12_evaluation.py` — milestone-specific tests

### API Verification Performed During Integration

- `GET http://localhost:8000/api/health` returned all three components (ai_detection, ai_recognition, database) in `ready` state with no errors.
- `GET http://localhost:8000/openapi.json` confirmed all endpoints registered, including the newly added `/api/recognize-frame`.
- The FastAPI service startup log confirmed SCRFD loaded in ~73ms, ArcFace in ~37ms, and the recognition cache loaded with enrolled student data present.
- `GET http://localhost:3001/api/health` confirmed the Node.js E-MIKHA backend running, with the `/api/face-attendance` bridge route registered in the startup log.

### Duplicate Attendance Handling (Verified)

1. **Application level:** `StudentObservation.confirmed = True` after first confirmation. All subsequent recognitions return `ALREADY_PRESENT` without touching the database.
2. **AI database level:** `UNIQUE(session_id, student_id)` constraint on `attendance_records`. `record_attendance()` returns `False` on a duplicate INSERT (verified by test 16).
3. **E-MIKHA level:** `UNIQUE(studentId, course, date)` on the `attendance` table. The bridge upsert uses `ON CONFLICT DO UPDATE`, so re-submission updates the status rather than failing or duplicating.

### Unknown Face Rejection (Verified)

Faces with `matched=False` or similarity below the 0.35 threshold always return `UNKNOWN` and produce zero database records regardless of how many times they appear (verified by tests 8, 9, 12 in the classroom suite).

---

## 12. CHALLENGES AND SOLUTIONS

| Challenge | Evidence in Project | Solution Implemented |
|---|---|---|
| **dlib incompatible with NumPy 2.x** | `requirements.txt` pins `numpy==1.26.4` with an explanatory comment | Pinned NumPy to 1.26.4; installed the dlib pre-built wheel separately before pip install |
| **FastAPI had no frame-recognition endpoint** | The original FastAPI service only exposed per-student attendance events; there was no endpoint accepting a raw image | Added `POST /api/recognize-frame` (`recognize_frame.py`), registered in `main.py`: accepts base64, runs SCRFD + ArcFace, returns per-face matches |
| **Frontend tried to call FastAPI directly with an endpoint that did not exist** | The first version of the scan loop attempted a direct browser fetch to a non-existent URL | Simplified the React scan loop to send frames only to the Node.js bridge; the bridge calls FastAPI internally |
| **Single-frame false positives could mark attendance** | A one-off accidental match would have recorded attendance immediately | Implemented the confirmation debounce: 3 matches within a 5-second window are required (`REQUIRED_CONFIRMATIONS = 3`, `RECOGNITION_WINDOW_SECONDS = 5`) |
| **Student ID mismatch between the face database and E-MIKHA** | Face enrolment and E-MIKHA use different ID formats | Two paths: use the ADM studentId as the face ID for automatic sync, or the `ai_identity_mapping` table for ID translation |
| **CORS blocked requests between services** | FastAPI's `ALLOWED_ORIGINS` originally listed only ports 3000 and 5173 | Added the Node.js origin (port 3001) to `ALLOWED_ORIGINS` in `main.py` |
| **Face alignment missing from the original crop pipeline** | Early code used a padded bounding-box crop; ArcFace expects canonically aligned faces | Implemented `face_align.py` using a 5-point similarity transform against the ArcFace 112×112 reference template, with a safe fallback to the padded crop |
| **Duplicate attendance records from repeated API calls** | Multiple recognitions of the same student per day | Three-layer protection: application-level confirmed flag, AI DB `UNIQUE(session_id, student_id)`, and E-MIKHA `ON CONFLICT DO UPDATE` upsert |
| **Attendance table stores course names as strings, not IDs** | The E-MIKHA `attendance.course` column holds course names | The bridge passes the exact course name string selected by the teacher, matching the manual attendance convention so records remain consistent |

---

## 13. LIMITATIONS

1. **Single webcam required:** The system depends on a webcam connected to the teacher's computer. Automated classroom CCTV scanning is not implemented.
2. **Face size dependency:** Recognition accuracy depends on the detected face being large and clear enough. Very small or partially occluded faces may be skipped.
3. **Threshold is manually configured:** The 0.35 cosine similarity threshold is set in code (`AI_RECOGNITION_THRESHOLD` in `ai_recognizer.py`). The evaluation framework exists (`ai_evaluate.py`) but calibration must be run manually and has not been re-run for the current cohort.
4. **Enrolment and recognition are separate sessions:** A student cannot be enrolled mid-attendance-session; enrolment must happen beforehand.
5. **Face embedding store is a JSON file:** `ai_students.json` is adequate for a small roster but is not a scalable vector database for hundreds of students.
6. **AI service is localhost-only:** The FastAPI service has API-key protection on the integration route but is designed for trusted local use, not network exposure.
7. **Session confirmation state is in-memory:** If the FastAPI service restarts mid-session, confirmation counters reset. Database records persist, and the engine reconstructs prior records on the next request.
8. **Sikhya Suchak is on hold:** The ML risk prediction module is built but not part of the completed core narrative.

---

## 14. FUTURE SCOPE

1. **CCTV / RTSP Stream Integration:** Replace the webcam loop with an RTSP stream reader so a fixed classroom camera can run attendance automatically without teacher involvement.
2. **Multi-classroom Attendance:** Multiple sessions running simultaneously on different cameras, all writing to the central E-MIKHA database.
3. **Improved Accuracy Evaluation:** Schedule the FAR/FRR/EER evaluation to run periodically and auto-update the recognition threshold based on measured score distributions.
4. **Vector Database:** Replace the JSON embedding store with FAISS or a similar vector index for fast similarity search at scale.
5. **Email/SMS Notifications:** Alert students or guardians when attendance falls below a threshold.
6. **Mobile Application:** A React Native app for students to view attendance and for teachers to run sessions from tablets.
7. **Re-enrollment Pipeline:** Allow adding new photos to an existing student's embedding without full re-enrolment.
8. **Complete the Sikhya Suchak integration:** Finish wiring the ML risk prediction module into the main UI.

---

## 15. CONCLUSION

E-MIKHA is a fully implemented full-stack administration management system with a working computer vision-based face attendance module. The project spans three independently running services, two production-grade deep learning models (SCRFD and ArcFace), a robust attendance confirmation engine covered by dozens of headless unit tests, and a REST API bridge connecting the Python AI pipeline to the Node.js administration system.

The core technical achievement is that face-confirmed attendance records land in the same database table as manually-marked attendance — same schema, same upsert logic, same duplicate prevention. From the perspective of the existing Attendance, Reports, and Analytics pages, face attendance is indistinguishable from manual attendance. Achieving this seamless integration required base64 image transport between three services, format conversion through the detection and alignment pipeline, multi-layer duplicate prevention, and identity resolution across two independent student databases.

The system is not a proof-of-concept: all services run together, the APIs are documented and tested, and the web UI for both enrolment and live attendance sessions is functional. Remaining work — CCTV stream support, automated threshold calibration, and a vector database — is clearly scoped as future enhancement rather than unfinished core functionality.

---

## 16. DEFENCE PREPARATION

### Recommended 12-Slide PPT Structure

| Slide | Title | Content |
|---|---|---|
| 1 | Title Slide | E-MIKHA Administration Management System. Name, institution (Aspire College, Kathmandu University), programme (B.Tech.Ed.IT), date. |
| 2 | Problem Statement | The 4 problems with traditional attendance (proxy fraud, manual errors, no real-time data, late reporting) — one line each with an icon. |
| 3 | Project Objectives | General objective in one sentence + 5 key specific objectives as bullets. |
| 4 | Technologies Used | Two-column layout: Frontend (React, Vite, Tailwind, Chart.js) and Backend (Node.js/Express, FastAPI, SQLite). Bottom row: AI stack (SCRFD, ArcFace, ONNX Runtime, OpenCV). |
| 5 | System Architecture | The 3-service diagram: Browser (5173) → Node.js (3001) → FastAPI (8000), with SQLite and JSON stores under each. Keep it one clean flowchart. |
| 6 | AI Models | Side-by-side comparison cards: SCRFD (det_500m.onnx, 2.5 MB, 640×640 input, boxes + 5 landmarks) vs ArcFace (w600k_mbf.onnx, 13.6 MB, 112×112 input, 512-d embedding, cosine threshold 0.35). |
| 7 | Face Recognition Workflow | The 8-step numbered pipeline: Webcam → SCRFD detection → 5-point alignment → ArcFace embedding → cosine similarity → threshold check → confirmation engine → write to database. |
| 8 | Attendance Confirmation Engine | State diagram: OBSERVING (1/3, 2/3) → CONFIRMED_PRESENT → ALREADY_PRESENT, with the 5-second window expiry causing a counter reset. Show PRESENT vs LATE rule. |
| 9 | E-MIKHA Integration | Show the bridge route flow and the identity mapping concept. Emphasise that face attendance writes into the SAME attendance table as manual marking. |
| 10 | Implementation & Testing | Left: completed milestones list. Right: test counts (21 attendance engine, 40 classroom simulation, 49 FastAPI backend) and what key tests proved (duplicate prevention, unknown rejection). |
| 11 | Limitations & Future Scope | Left column: 4 limitations. Right column: 4 future enhancements (CCTV/RTSP first — it is the headline future item). |
| 12 | Conclusion | Three sentences: what was built, what problem it solves, what makes it significant. End with "Thank you — Questions?" |

### 15 Likely Viva Questions with Simple Answers

**Q1: What is the difference between face detection and face recognition?**
Face detection answers "Is there a face in this image?" and returns a bounding box. Face recognition answers "Whose face is this?" and returns a student identity. In this project SCRFD does detection and ArcFace does recognition — two separate models doing two separate jobs.

**Q2: What is a 512-dimensional embedding?**
When ArcFace processes a face image it outputs 512 numbers that mathematically describe that face — like a numeric fingerprint. The same person photographed twice produces very similar lists; different people produce different lists. We store this list at enrolment and compare against it during recognition.

**Q3: What is cosine similarity and why did you use it?**
It measures how similar two vectors are, from −1 to +1. Because both embeddings are L2-normalised, cosine similarity reduces to a simple dot product, which NumPy computes against every enrolled student in one matrix multiplication — under a millisecond. A score of 0.35 or above counts as a match.

**Q4: Why do you require 3 confirmations instead of marking attendance on the first match?**
A single frame match could be a false positive — a brief misidentification. Requiring 3 recognitions within 5 seconds proves the student is consistently present. This debounce is what makes the system reliable.

**Q5: How do you decide PRESENT versus LATE?**
Each session records a start time and a late-after threshold (default 10 minutes, configurable per session). If the confirmation timestamp falls within that window, the record is PRESENT; after it, LATE. Both are stored as valid attendance — the difference is timing only.

**Q6: Why SCRFD instead of Haar Cascade?**
SCRFD is a deep learning detector using a Feature Pyramid Network: it is faster (~10ms per frame), more accurate for non-frontal and small faces, and — critically — it also outputs the 5 facial landmarks needed for alignment. Haar Cascade served as the Milestone 1 baseline but cannot provide landmarks.

**Q7: What is face alignment and why does it matter?**
Alignment warps the detected face so the eyes, nose, and mouth sit at fixed pixel positions inside a 112×112 image. ArcFace was trained on faces aligned exactly this way, so feeding it an unaligned crop produces a weaker embedding. We use the 5 SCRFD landmarks and OpenCV's similarity transform to do this, with a padded-crop fallback.

**Q8: How do you prevent duplicate attendance records?**
Three independent layers: the application-level confirmed flag stops re-processing after the first confirmation; the AI database has a UNIQUE(session_id, student_id) constraint; and the E-MIKHA attendance table has UNIQUE(studentId, course, date) with an ON CONFLICT upsert. A duplicate physically cannot be stored.

**Q9: How do the Node.js backend and the Python FastAPI service communicate?**
Pure HTTP REST. The browser sends a webcam frame to the Node.js bridge; the bridge POSTs the base64 image to FastAPI's /api/recognize-frame; FastAPI returns recognised faces as JSON; the bridge then calls the confirmation-events endpoint per face. The browser never talks to Python directly — Node.js is the single gateway.

**Q10: Why SQLite rather than MySQL or PostgreSQL?**
SQLite is serverless and file-based — no separate database server to install or administer — yet it is ACID-compliant and supports every SQL feature this project needs, including the UNIQUE constraints our duplicate prevention depends on. For a college-scale deployment it is the right size; PostgreSQL would only become necessary with very high concurrent load.

**Q11: How was the 0.35 threshold chosen and how could it be improved?**
It is the conservative starting point recommended in ArcFace documentation: same-person webcam similarities typically fall between 0.35 and 0.75, different-person scores below about 0.3. The project also includes an evaluation framework (ai_evaluate.py) that computes FAR, FRR, and EER from real genuine/impostor score distributions, which is how the threshold would be calibrated for a specific cohort.

**Q12: What are the two databases and why two?**
The AI service keeps its own SQLite attendance database (sessions and confirmed recognition events) and a JSON embedding store, because the recognition pipeline needs its embeddings and session state. E-MIKHA's SQLite database is the master administrative record. When the engine confirms a student, the bridge writes into E-MIKHA's attendance table so the record appears in every report the institution already uses.

**Q13: What is identity mapping?**
A table linking the student ID used in the face database to the student ID in E-MIKHA, for cases where the two systems use different formats. If the teacher enrols the face using the student's E-MIKHA ID, no mapping is needed at all — the IDs match directly.

**Q14: Walk me through enrolment.**
The teacher opens the Enroll tab, picks a student from the E-MIKHA dropdown (which fills in the student ID and name), opens the webcam, and captures a few photos. Each photo goes to the Node.js bridge, which forwards it to FastAPI's enrol endpoint. There, SCRFD must find exactly one face; ArcFace produces its 512-d embedding; the record is saved to the embedding store and the in-memory recogniser cache reloads immediately.

**Q15: What would you improve if you redid the project?**
Three things: build the CCTV/RTSP stream path first, since a fixed classroom camera is far more practical than a teacher-operated webcam; use a vector database such as FAISS for embeddings so similarity search scales past a small roster; and automate threshold calibration by periodically running the FAR/FRR evaluation rather than editing the constant by hand.

---

### How to Speak the Technical Workflow in Plain Language (60-second version)

"The teacher starts an attendance session from the web app. The browser grabs a webcam picture every two seconds and sends it to our Node.js server. The Node.js server forwards it to a Python service, where a deep learning model called SCRFD finds every face in the picture and marks its position. A second model, ArcFace, converts each face into 512 numbers — a mathematical fingerprint of that face. We compare that fingerprint against the fingerprints we stored when students enrolled, using cosine similarity. If the best match scores at least 0.35, we know who it is; otherwise we call them unknown. We don't trust a single match — the student must be recognised three times within five seconds. Once that happens, the system confirms them present, checks the session clock to decide present or late, and writes the record straight into the same attendance database the college already uses for manual attendance. That means every report, every analytics chart, and every teacher's attendance view picks it up automatically — no separate system, no duplicate records, no proxy attendance."
