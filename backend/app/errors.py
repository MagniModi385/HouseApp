class AppError(Exception):
    """An expected failure that maps to the §11 error format."""

    def __init__(
        self,
        status_code: int,
        error_code: str,
        message: str,
        details: object | None = None,
    ) -> None:
        self.status_code = status_code
        self.error_code = error_code
        self.message = message
        self.details = details
        super().__init__(message)
