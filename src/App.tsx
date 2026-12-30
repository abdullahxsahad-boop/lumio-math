import { Suspense, lazy } from 'react';
import { RoleLoginView } from './components/RoleLoginView';
import { OfflineBanner } from './components/OfflineBanner';
import { ForcePinChangeGate, PdpaNoticeModal } from './components/SecurityGates';
import { StudentView } from './components/StudentView';
import { useAppStore } from './store/useAppStore';

const AdminView = lazy(() =>
  import('./components/AdminView').then((m) => ({ default: m.AdminView }))
);
const TeacherView = lazy(() =>
  import('./components/TeacherView').then((m) => ({ default: m.TeacherView }))
);

function ViewLoadingFallback() {
  return (
    <div className="min-h-svh bg-paper-grid flex items-center justify-center p-4">
      <div
        role="status"
        aria-live="polite"
        aria-label="กำลังโหลดหน้าจอ"
        className="lumio-enter w-full max-w-xs rounded-[28px] border border-slate-200/80 bg-white/95 backdrop-blur px-8 py-8 text-center shadow-[0_20px_56px_rgba(15,23,42,0.08)] space-y-5"
      >
        <div
          aria-hidden="true"
          className="w-14 h-14 mx-auto rounded-2xl bg-[linear-gradient(145deg,#2563eb,#0891b2)] text-white flex items-center justify-center text-2xl font-extrabold shadow-[0_10px_24px_rgba(37,99,235,0.28)]"
        >
          ∑+
        </div>
        <div className="space-y-1">
          <p className="text-lg font-extrabold tracking-tight text-slate-900">LUMIO</p>
          <p className="text-xs font-medium text-slate-500">กำลังเตรียมพื้นที่เรียนรู้ของคุณ...</p>
        </div>
        <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div className="h-full w-2/5 rounded-full bg-[linear-gradient(90deg,#1d4ed8,#06b6d4)] lumio-progress-indeterminate" />
        </div>
      </div>
    </div>
  );
}

export function App() {
  const {
    repositoryModeLabel,
    repositoryMode,
    serverClockOffsetMs,
    isPhase1SecurityReady,
    isRepositoryReady,
    repositoryError,
    saveError,
    clearSaveError,
    db,
    currentUser,
    isAuthorizedAdmin,
    currentStudent,
    currentTeacher,
    loginAsProfile,
    authenticateStudent,
    authenticateStaff,
    registerStudentRemote,
    registerAndLoginStudent,
    logout,
    getVisibleLessonsForStudent,
    startOrResumeQuizAttempt,
    updateQuizDraft,
    submitQuizAttempt,
    addLesson,
    updateLessonStatus,
    updateLessonExplanationPolicy,
    updateLessonRetakePolicy,
    updateLessonSchedule,
    addExerciseToLesson,
    updateExerciseInLesson,
    deleteExerciseFromLesson,
    schoolCurrentAcademicYearId,
    selectedAcademicYearId,
    selectAcademicYear,
    updateSchoolName,
    addAcademicYear,
    setActiveAcademicYear,
    toggleArchiveAcademicYear,
    getAcademicYearImpact,
    deleteAcademicYearSafely,
    addGrade,
    toggleGradeActive,
    addClassroom,
    updateClassroom,
    toggleClassroomActive,
    addTeacher,
    updateTeacherAssignments,
    deleteTeacher,
    deleteStudent,
    resetTeacherPassword,
    resetStudentPin,
    requestStudentPinReset,
    changeOwnStudentPin,
    listPinResetRequests,
    approvePinResetRequest,
    rejectPinResetRequest,
    acceptPdpaNotice,
    gradeWrittenAnswer,
    addMissingStandardGrades,
    importStudentsBatchLocal,
    transferOrUpdateStudent,
    applyRestoredDatabase,
    resetDemoData,
  } = useAppStore();

  if (!isRepositoryReady) return <ViewLoadingFallback />;
  if (repositoryError) return (
    <div className="min-h-svh bg-paper-grid flex items-center justify-center p-4">
      <div role="alert" className="lumio-enter w-full max-w-md rounded-[28px] border border-rose-200 bg-white p-7 text-center shadow-[0_20px_56px_rgba(15,23,42,0.08)] space-y-4">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center text-xl font-bold" aria-hidden="true">!</div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-slate-900">เชื่อมต่อระบบไม่สำเร็จ</h1>
          <p className="text-sm text-slate-600 leading-relaxed">{repositoryError}</p>
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full min-h-[48px] py-2.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition active:scale-[0.985]"
        >
          ลองเชื่อมต่ออีกครั้ง
        </button>
      </div>
    </div>
  );

  if (!currentUser) {
    return (
      <>
        <OfflineBanner />
        <RoleLoginView
          db={db}
          modeLabel={repositoryModeLabel}
          isSupabaseMode={repositoryMode === 'supabase'}
          currentAcademicYearId={schoolCurrentAcademicYearId}
          onLoginProfile={loginAsProfile}
          onAuthenticateStudent={authenticateStudent}
          onAuthenticateStaff={authenticateStaff}
          onRequestStudentPinReset={requestStudentPinReset}
          onRegisterStudentRemote={registerStudentRemote}
          onRegisterStudent={registerAndLoginStudent}
        />
      </>
    );
  }

  const saveErrorBanner = (
    <>
      <OfflineBanner />
      {saveError ? (
        <div
          role="alert"
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:max-w-md z-50 flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 shadow-lg"
        >
          <span>{saveError}</span>
          <button
            type="button"
            onClick={clearSaveError}
            className="shrink-0 font-semibold text-rose-700 hover:text-rose-900"
          >
            ปิด
          </button>
        </div>
      ) : null}
    </>
  );

  const needsPdpaAck = Boolean(
    repositoryMode === 'supabase' && isPhase1SecurityReady && !currentUser.pdpaConsentedAt
  );

  if (currentUser.role === 'student' && currentStudent) {
    if (currentStudent.mustChangePin) {
      return (
        <>
          {saveErrorBanner}
          <ForcePinChangeGate
            studentName={currentUser.fullName}
            studentCode={currentStudent.studentCode}
            tempPinExpiresAt={currentStudent.tempPinExpiresAt}
            onChangePin={changeOwnStudentPin}
            onLogout={logout}
          />
        </>
      );
    }
    return (
      <>
        {saveErrorBanner}
        <PdpaNoticeModal
          open={needsPdpaAck}
          schoolName={db.school.name}
          onAccept={() => acceptPdpaNotice('1.0')}
        />
        <StudentView
          db={db}
          student={currentStudent}
          profile={currentUser}
          modeLabel={repositoryModeLabel}
          visibleLessons={getVisibleLessonsForStudent(currentStudent)}
          serverClockOffsetMs={serverClockOffsetMs}
          onStartOrResumeQuiz={startOrResumeQuizAttempt}
          onUpdateQuizDraft={updateQuizDraft}
          onSubmitQuiz={submitQuizAttempt}
          onLogout={logout}
        />
      </>
    );
  }

  if (currentUser.role === 'teacher' && currentTeacher) {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        {saveErrorBanner}
        <PdpaNoticeModal
          open={needsPdpaAck}
          schoolName={db.school.name}
          onAccept={() => acceptPdpaNotice('1.0')}
        />
        <TeacherView
          db={db}
          teacher={currentTeacher}
          modeLabel={repositoryModeLabel}
          isSupabaseMode={repositoryMode === 'supabase'}
          onAddLesson={addLesson}
          onUpdateLessonStatus={updateLessonStatus}
          onUpdateLessonExplanationPolicy={updateLessonExplanationPolicy}
          onUpdateLessonRetakePolicy={updateLessonRetakePolicy}
          onUpdateLessonSchedule={updateLessonSchedule}
          onAddExercise={addExerciseToLesson}
          onUpdateExercise={updateExerciseInLesson}
          onDeleteExercise={deleteExerciseFromLesson}
          onListPinResetRequests={listPinResetRequests}
          onApprovePinResetRequest={approvePinResetRequest}
          onRejectPinResetRequest={rejectPinResetRequest}
          onGradeWrittenAnswer={gradeWrittenAnswer}
          onLogout={logout}
        />
      </Suspense>
    );
  }

  if (isAuthorizedAdmin && currentUser.role === 'admin') {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        {saveErrorBanner}
        <PdpaNoticeModal
          open={needsPdpaAck}
          schoolName={db.school.name}
          onAccept={() => acceptPdpaNotice('1.0')}
        />
        <AdminView
          db={db}
          admin={currentUser}
          modeLabel={repositoryModeLabel}
          isSupabaseMode={repositoryMode === 'supabase'}
          selectedAcademicYearId={selectedAcademicYearId}
          onSelectAcademicYear={selectAcademicYear}
          onUpdateSchoolName={updateSchoolName}
          onAddAcademicYear={addAcademicYear}
          onSetActiveAcademicYear={setActiveAcademicYear}
          onToggleArchiveAcademicYear={toggleArchiveAcademicYear}
          getAcademicYearImpact={getAcademicYearImpact}
          onDeleteAcademicYearSafely={deleteAcademicYearSafely}
          onAddGrade={addGrade}
          onToggleGradeActive={toggleGradeActive}
          onAddClassroom={addClassroom}
          onUpdateClassroom={updateClassroom}
          onToggleClassroomActive={toggleClassroomActive}
          onAddTeacher={addTeacher}
          onUpdateTeacherAssignments={updateTeacherAssignments}
          onDeleteTeacher={deleteTeacher}
          onDeleteStudent={deleteStudent}
          onResetTeacherPassword={resetTeacherPassword}
          onResetStudentPin={resetStudentPin}
          onListPinResetRequests={listPinResetRequests}
          onApprovePinResetRequest={approvePinResetRequest}
          onRejectPinResetRequest={rejectPinResetRequest}
          onAddMissingStandardGrades={addMissingStandardGrades}
          onImportStudentsBatchLocal={importStudentsBatchLocal}
          onUpdateLessonStatus={updateLessonStatus}
          onUpdateLessonExplanationPolicy={updateLessonExplanationPolicy}
          onTransferOrUpdateStudent={transferOrUpdateStudent}
          onApplyRestoredDatabase={applyRestoredDatabase}
          onResetDemo={resetDemoData}
          onLogout={logout}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-paper-grid flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-6 text-center space-y-4 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">ไม่พบข้อมูลบัญชีที่เชื่อมกับสิทธิ์นี้</h1>
        <p className="text-sm text-slate-600">
          เซสชันอาจไม่สมบูรณ์หรือข้อมูลผู้ใช้ถูกเปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่อีกครั้ง
        </p>
        <button
          type="button"
          onClick={logout}
          className="w-full py-2.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
        >
          กลับไปหน้าเข้าสู่ระบบ
        </button>
      </div>
    </div>
  );
}

export default App;
