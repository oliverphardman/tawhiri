MCP Server
==========

Tawhiri serves the `Model Context Protocol <https://modelcontextprotocol.io>`_ over
Streamable HTTP at ``/api/v2/mcp``, so AI assistants can predict flights directly. It
is stateless, needs no authentication, and asks to be identified through the
``User-Agent`` header like the rest of the API.

Tools
-----

========================  =========================================================
``predict_flight``        Predicts flights from a launch position and profile
``get_flight``            A flight that was predicted earlier
``create_plan``           Starts searching a launch window for flights satisfying rules
``get_plan``              How a plan's search is going
``get_flight_set``        The flights a plan found
``get_elevation``         Ground elevation at a location
``get_latest_dataset``    The latest forecasts and their time ranges
========================  =========================================================

Each tool takes the parameters of the matching REST endpoint, and reports the same
errors with the same messages. Flights come back as their launch, apex and landing
points. Set ``include_trajectory`` to receive every point.

A plan search runs in the background: call ``create_plan``, then ``get_plan`` until its
status is ``complete``, then ``get_flight_set`` with its ``flight_set_id``.

The tools wrap the services behind the REST API, and ``tawhiri.mcp`` holds nothing
else. See ``diagrams/mcp.puml``.
