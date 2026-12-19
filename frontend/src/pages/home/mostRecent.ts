import type { Project } from '../../api/projects'

/** The project changed most recently: the one a person most likely wants to carry on with. */
export function mostRecent(projects: Project[]): Project | undefined {
  return projects.reduce<Project | undefined>(
    (best, p) => (best === undefined || Date.parse(p.updated_at) > Date.parse(best.updated_at) ? p : best),
    undefined,
  )
}
