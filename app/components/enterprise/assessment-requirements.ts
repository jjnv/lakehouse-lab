import type { LearnerDashboard, ModuleProgressPublic } from "../../enterprise/contracts";

export const ASSOCIATE_CORE_MODULES = 12;

export type RequirementProgress = { completed: number; required: number; met: boolean };

/**
 * Lo que el servidor exigirá al iniciar un simulacro (assertAssessmentAvailable). Aquí solo se
 * anticipa para explicarlo antes del clic: la decisión sigue siendo del servidor.
 */
export function simulatorRequirement(dashboard: Pick<LearnerDashboard, "modules" | "progress">, mode: "associate" | "professional"): RequirementProgress {
  const required = mode === "associate" ? dashboard.modules.slice(0, ASSOCIATE_CORE_MODULES) : dashboard.modules;
  const passed = new Set(dashboard.progress.filter((item) => item.completed).map((item) => item.moduleId));
  const completed = required.filter((module) => passed.has(module.id)).length;
  return { completed, required: required.length, met: completed === required.length };
}

/** El test de un módulo exige sus lecciones y el laboratorio. */
export function moduleQuizRequirement(progress: Pick<ModuleProgressPublic, "completedLessonIds" | "labAttested"> | undefined, lessonCount: number): RequirementProgress {
  const completed = Math.min(progress?.completedLessonIds.length ?? 0, lessonCount) + Number(Boolean(progress?.labAttested));
  return { completed, required: lessonCount + 1, met: completed === lessonCount + 1 };
}
