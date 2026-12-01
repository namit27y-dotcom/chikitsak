"""Daily reset of the "taken today" flag on medications."""
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import or_, update
from sqlalchemy.orm import Session

from app.models.medication import Medication

APP_TIMEZONE = ZoneInfo("Asia/Kolkata")


def today_local() -> date:
    return datetime.now(APP_TIMEZONE).date()


def reset_stale_doses(db: Session, user_id: int) -> None:
    """Clear taken_today for doses ticked on a previous day (or with no recorded day)."""
    today = today_local()
    result = db.execute(
        update(Medication)
        .where(
            Medication.user_id == user_id,
            Medication.taken_today.is_(True),
            or_(Medication.taken_date.is_(None), Medication.taken_date < today),
        )
        .values(taken_today=False, taken_date=None)
    )
    if result.rowcount:
        db.commit()
