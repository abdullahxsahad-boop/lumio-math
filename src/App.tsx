import { Suspense, lazy } from 'react';
import { RoleLoginView } from './components/RoleLoginView';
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
    <div className="min-h-screen bg-paper-grid flex items-center justify-center p-4">
      <div
        role="status"
        aria-live="polite"
        aria-label="กำลังโหลดหน้าจอ"
        className="w-full max-w-sm bg-white rounded-3xl border border-slate-200 px-8 py-6 text-center shadow-sm space-y-3"
      >
        <div aria-hidden="true" className="w-8 h-8 border-4 border-blue-200 border-t-blue-700 rounded-full animate-spin mx-auto" />
        <p className="text-sm font-medium text-slate-600">กำลังโหลดหน้าจอ...</p>
        <div aria-hidden="true" className="space-y-2 pt-1">
          <div className="h-3 rounded-full bg-slate-200 animate-pulse mx-auto w-3/4" />
          <div className="h-3 rounded-full bg-slate-200 animate-pulse mx-auto w-1/2" />
          <div className="h-3 rounded-full bg-slate-200 animate-pulse mx-auto w-2/3" />
        </div>
      </div>
    </div>
  );
}

export function App() {
  const {
    repositoryModeLabel,
    repositoryMode,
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
    toggleLessonExplanations,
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
    transferOrUpdateStudent,
    applyRestoredDatabase,
    resetDemoData,
  } = useAppStore();

  if (!isRepositoryReady) return <ViewLoadingFallback />;
  if (repositoryError) return (
    <div className="min-h-screen bg-paper-grid flex items-center justify-center p-4">
      <div role="alert" className="max-w-lg rounded-3xl border border-rose-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">เชื่อมต่อระบบไม่ได้</h1>
        <p className="mt-2 text-sm text-slate-600">{repositoryError}</p>
      </div>
    </div>
  );

  if (!currentUser) {
    return (
      <RoleLoginView
        db={db}
        modeLabel={repositoryModeLabel}
        isSupabaseMode={repositoryMode === 'supabase'}
        currentAcademicYearId={schoolCurrentAcademicYearId}
        onLoginProfile={loginAsProfile}
        onAuthenticateStudent={authenticateStudent}
        onAuthenticateStaff={authenticateStaff}
        onRegisterStudentRemote={registerStudentRemote}
        onRegisterStudent={registerAndLoginStudent}
      />
    );
  }

  const saveErrorBanner = saveError ? (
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
  ) : null;

  if (currentUser.role === 'student' && currentStudent) {
    return (
      <>
        {saveErrorBanner}
        <StudentView
          db={db}
          student={currentStudent}
          profile={currentUser}
          modeLabel={repositoryModeLabel}
          visibleLessons={getVisibleLessonsForStudent(currentStudent)}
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
        <TeacherView
          db={db}
          teacher={currentTeacher}
          modeLabel={repositoryModeLabel}
          onAddLesson={addLesson}
          onUpdateLessonStatus={updateLessonStatus}
          onUpdateLessonExplanationPolicy={updateLessonExplanationPolicy}
          onUpdateLessonRetakePolicy={updateLessonRetakePolicy}
          onToggleLessonExplanations={toggleLessonExplanations}
          onAddExercise={addExerciseToLesson}
          onUpdateExercise={updateExerciseInLesson}
          onDeleteExercise={deleteExerciseFromLesson}
          onLogout={logout}
        />
      </Suspense>
    );
  }

  if (isAuthorizedAdmin && currentUser.role === 'admin') {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        {saveErrorBanner}
        <AdminView
          db={db}
          admin={currentUser}
          modeLabel={repositoryModeLabel}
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
