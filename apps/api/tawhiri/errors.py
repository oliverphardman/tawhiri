class TawhiriError(Exception):
    pass


class InvalidRequest(TawhiriError):
    def __init__(self, message, parameter=None):
        super().__init__(message)
        self.parameter = parameter


class ForecastNotFound(TawhiriError):
    pass


class ForecastUnavailable(TawhiriError):
    pass


class ElevationUnavailable(TawhiriError):
    pass


class RecordNotFound(TawhiriError):
    pass


class RecordExpired(TawhiriError):
    pass


class AssistantUnavailable(TawhiriError):
    pass


class AssistantFailed(TawhiriError):
    pass
