"""Projects: create, list, read, update, duplicate, delete (plan P2.4)."""

from datetime import UTC, datetime

from fastapi import APIRouter, Response
from sqlalchemy import select

from app.dependencies.auth import CurrentUser, DbSession, OwnedProject
from app.errors import AppError
from app.models.job import Job
from app.models.project import Project
from app.schemas.project import ProjectCreate, ProjectRead, ProjectUpdate
from app.services.sides import ensure_sides

router = APIRouter(prefix="/projects", tags=["projects"])

SETTING_FIELDS = (
    "storeys",
    "region_code",
    "currency",
    "display_units",
    "surface_condition",
    "climate",
    "contingency_pct",
    "tax_pct_material",
    "tax_pct_labour",
    "scaffolding_mode",
    "scaffolding_rate_minor",
)


@router.post("", status_code=201, response_model=ProjectRead)
def create_project(body: ProjectCreate, user: CurrentUser, db: DbSession) -> Project:
    project = Project(owner_id=user.id, name=body.name.strip(), **body.model_dump(exclude={"name"}))
    db.add(project)
    db.flush()
    ensure_sides(db, project)
    db.commit()
    db.refresh(project)
    return project


@router.get("", response_model=list[ProjectRead])
def list_projects(user: CurrentUser, db: DbSession) -> list[Project]:
    stmt = (
        select(Project)
        .where(Project.owner_id == user.id, Project.deleted_at.is_(None))
        .order_by(Project.updated_at.desc())
    )
    return list(db.execute(stmt).scalars())


@router.get("/{project_id}", response_model=ProjectRead)
def get_project(project: OwnedProject) -> Project:
    return project


@router.patch("/{project_id}", response_model=ProjectRead)
def update_project(body: ProjectUpdate, project: OwnedProject, db: DbSession) -> Project:
    if body.version != project.version:
        raise AppError(
            409,
            "VERSION_CONFLICT",
            "This project changed in another window",
            {"current_version": project.version},
        )
    changes = body.model_dump(exclude_unset=True, exclude={"version"})
    if changes.get("name") is not None:
        changes["name"] = changes["name"].strip()
    for field, value in changes.items():
        if value is not None:
            setattr(project, field, value)
    project.version += 1
    db.commit()
    db.refresh(project)
    return project


@router.post("/{project_id}/duplicate", status_code=201, response_model=ProjectRead)
def duplicate_project(project: OwnedProject, db: DbSession) -> Project:
    copy = Project(
        owner_id=project.owner_id,
        name=f"{project.name} (copy)"[:120],
        **{field: getattr(project, field) for field in SETTING_FIELDS},
    )
    db.add(copy)
    db.flush()
    ensure_sides(db, copy)
    db.commit()
    db.refresh(copy)
    return copy


@router.delete("/{project_id}", status_code=204)
def delete_project(project: OwnedProject, user: CurrentUser, db: DbSession) -> Response:
    """Soft delete; a cleanup job removes the stored files (none exist before Phase 3)."""
    project.deleted_at = datetime.now(UTC)
    project.version += 1
    db.add(Job(type="cleanup_project", owner_id=user.id, project_id=project.id))
    db.commit()
    return Response(status_code=204)
