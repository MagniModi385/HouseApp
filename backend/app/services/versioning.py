"""Optimistic locking on the project (plan 5.7): a stale `version` is a conflict."""

from app.errors import AppError
from app.models.project import Project


def check_and_bump(project: Project, version: int) -> None:
    if version != project.version:
        raise AppError(
            409,
            "VERSION_CONFLICT",
            "This project changed in another window",
            {"current_version": project.version},
        )
    project.version += 1
