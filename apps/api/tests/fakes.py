class FakeTable:
    def __init__(self, items):
        self._items = items

    def put_item(self, Item):
        self._items[Item["id"]] = Item

    def get_item(self, Key):
        item = self._items.get(Key["id"])
        return {"Item": item} if item else {}

    def batch_writer(self, overwrite_by_pkeys=None):
        table = self

        class Writer:
            def __enter__(self):
                return table

            def __exit__(self, *exception):
                return False

        return Writer()


class FakeDynamo:
    """Answers batch reads in halves, as DynamoDB does when it is throttled."""

    def __init__(self):
        self.tables = {}

    def Table(self, name):
        return FakeTable(self.tables.setdefault(name, {}))

    def batch_get_item(self, RequestItems):
        ((name, request),) = RequestItems.items()
        keys = request["Keys"]
        answered, left = keys[: max(1, len(keys) // 2)], keys[max(1, len(keys) // 2) :]
        items = self.tables.get(name, {})
        response = {
            "Responses": {name: [items[k["id"]] for k in answered if k["id"] in items]}
        }
        if left:
            response["UnprocessedKeys"] = {name: {"Keys": left}}
        return response


class FakeLambda:
    def __init__(self):
        self.invocations = []

    def invoke(self, **arguments):
        self.invocations.append(arguments)
