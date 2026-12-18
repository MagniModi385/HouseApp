"""Small admin commands: python -m app.cli create-admin you@example.com"""

import argparse
import sys

from sqlalchemy import func, select

from app.db.session import SessionLocal
from app.models.user import User


def create_admin(email: str) -> int:
    with SessionLocal() as session:
        user = session.execute(
            select(User).where(func.lower(User.email) == email.strip().lower())
        ).scalar_one_or_none()
        if user is None:
            print(f"No account with e-mail {email}. Register it first, then run this again.")
            return 1
        user.is_admin = True
        session.commit()
        print(f"{user.email} is now an administrator (same login page as everyone).")
        return 0


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    admin = sub.add_parser("create-admin", help="make an existing account an administrator")
    admin.add_argument("email")
    args = parser.parse_args()
    if args.command == "create-admin":
        return create_admin(args.email)
    return 2


if __name__ == "__main__":
    sys.exit(main())
