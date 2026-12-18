"""Errors a job handler can raise to tell the worker what to do."""


class JobError(Exception):
    """A failed job; the worker retries it until `max_attempts`."""

    error_code = "JOB_FAILED"
    retryable = True


class NonRetryableJobError(JobError):
    """A failure that retrying cannot fix (bad payload, unknown type, ...)."""

    retryable = False


class UnknownJobTypeError(NonRetryableJobError):
    error_code = "UNKNOWN_JOB_TYPE"
