from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.project import Project
from app.models.side import SIDE_NAMES, Side


def ensure_sides(db: Session, project: Project) -> list[Side]:
    """The four sides of a project (plan P3.5). Created on first use, in a fixed order."""
    existing = {
        s.name: s for s in db.execute(select(Side).where(Side.project_id == project.id)).scalars()
    }
    for name in SIDE_NAMES:
        if name not in existing:
            side = Side(project_id=project.id, name=name)
            db.add(side)
            existing[name] = side
    db.flush()
    return [existing[name] for name in SIDE_NAMES]
