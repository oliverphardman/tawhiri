from collections import OrderedDict
from threading import Lock


class ByteCache:
    """A thread-safe, least recently used cache bounded by the size of its values."""

    def __init__(self, capacity):
        self._capacity = capacity
        self._values = OrderedDict()
        self._size = 0
        self._lock = Lock()

    def keys(self):
        with self._lock:
            return list(self._values)

    def get(self, key, load):
        with self._lock:
            if key in self._values:
                self._values.move_to_end(key)
                return self._values[key]
        value = load()
        with self._lock:
            if key not in self._values:
                self._values[key] = value
                self._size += len(value)
                while self._size > self._capacity and len(self._values) > 1:
                    _, evicted = self._values.popitem(last=False)
                    self._size -= len(evicted)
        return value
