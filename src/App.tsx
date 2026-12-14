import { AdminView } from './components/AdminView';
import { RoleLoginView } from './components/RoleLoginView';
import { StudentView } from './components/StudentView';
import { TeacherView } from './components/TeacherView';
import { useAppStore } from './store/useAppStore';

export function App() {
  const {
    repositoryModeLabel,
    db,
    currentUser,
    currentStudent,
    currentTeacher,
    loginAsProfile,
    registerAndLoginStudent,
    logout,
    getVisibleLessonsForStudent,
    startOrResumeQuizAttempt,
    updateQuizDraft,
    submitQuizAttempt,
    addLesson,
    updateLessonStatus,
    updateLessonExplanationPolicy,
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
    transferOrUpdateStudent,
    applyRestoredDatabase,
    resetDemoData,
  } = useAppStore();

  if (!currentUser) {
    return (
      <RoleLoginView
        db={db}
        modeLabel={repositoryModeLabel}
        currentAcademicYearId={schoolCurrentAcademicYearId}
        onLoginProfile={loginAsProfile}
        onRegisterStudent={registerAndLoginStudent}
      />
    );
  }

  if (currentUser.role === 'student' && currentStudent) {
    return (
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
    );
  }

  if (currentUser.role === 'teacher' && currentTeacher) {
    return (
      <TeacherView
        db={db}
        teacher={currentTeacher}
        modeLabel={repositoryModeLabel}
        onAddLesson={addLesson}
        onUpdateLessonStatus={updateLessonStatus}
        onUpdateLessonExplanationPolicy={updateLessonExplanationPolicy}
        onToggleLessonExplanations={toggleLessonExplanations}
        onAddExercise={addExerciseToLesson}
        onUpdateExercise={updateExerciseInLesson}
        onDeleteExercise={deleteExerciseFromLesson}
        onLogout={logout}
      />
    );
  }

  return (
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
      onUpdateLessonStatus={updateLessonStatus}
      onUpdateLessonExplanationPolicy={updateLessonExplanationPolicy}
      onTransferOrUpdateStudent={transferOrUpdateStudent}
      onApplyRestoredDatabase={applyRestoredDatabase}
      onResetDemo={resetDemoData}
      onLogout={logout}
    />
  );
}

export default App;
