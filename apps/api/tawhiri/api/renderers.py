import csv
from io import StringIO
from xml.etree import ElementTree

from fastapi import Response
from pydantic_core import to_json

from tawhiri.api.schemas import (
    PlanFlight,
    PlanOutput,
    PlanResponse,
    PlanRuleResult,
    PlanSummary,
    Trajectory,
    TrajectoryPoint,
)
from tawhiri.timestamps import format_timestamp

_FAILED_TITLE = "Prediction failed"
_KML_NAMESPACE = "http://www.opengis.net/kml/2.2"


def _point(point):
    return {
        "datetime": format_timestamp(point.time),
        "latitude": point.latitude,
        "longitude": point.longitude,
        "altitude": point.altitude,
    }


def _entry(prediction):
    entry = {"commence_datetime": format_timestamp(prediction.commencement)}
    if prediction.error:
        entry["error"] = {"title": _FAILED_TITLE, "detail": prediction.error}
    else:
        entry["trajectory"] = {
            "apex": prediction.apex,
            "points": [_point(point) for point in prediction.points],
        }
    entry["warnings"] = prediction.warnings
    return entry


def render_json(result):
    body = {"params": result.parameters} if result.parameters["include_params"] else {}
    body["output"] = {
        "predictions": [_entry(p) for p in result.predictions],
        "attributions": result.attributions,
    }
    return Response(to_json(body), media_type="application/json")


def _attachment(content, media_type, parameters, extension):
    filename = (
        f"{parameters['commence_window_start_date']}_"
        f"{parameters['launch_latitude']:.4f}_{parameters['launch_longitude']:.4f}_"
        f"{parameters['profile']}.{extension}"
    )
    return Response(
        content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def render_csv(result):
    output = StringIO()
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(
        ["commence_datetime", "datetime", "latitude", "longitude", "altitude", "error"]
    )
    for prediction in result.predictions:
        commencement = format_timestamp(prediction.commencement)
        if prediction.error:
            writer.writerow([commencement, "", "", "", "", prediction.error])
        for point in prediction.points:
            writer.writerow(
                [
                    commencement,
                    format_timestamp(point.time),
                    f"{point.latitude:.5f}",
                    f"{point.longitude:.5f}",
                    f"{point.altitude:.1f}",
                    "",
                ]
            )
    return _attachment(output.getvalue(), "text/csv", result.parameters, "csv")


def _element(parent, tag, text=None):
    element = ElementTree.SubElement(parent, tag)
    element.text = text
    return element


def _coordinates(point):
    return f"{point.longitude:.5f},{point.latitude:.5f},{point.altitude:.1f}"


def _placemark(parent, name, geometry, coordinates):
    placemark = _element(parent, "Placemark")
    _element(placemark, "name", name)
    shape = _element(placemark, geometry)
    _element(shape, "altitudeMode", "absolute")
    _element(shape, "coordinates", coordinates)


def _folder(document, prediction):
    folder = _element(document, "Folder")
    _element(folder, "name", format_timestamp(prediction.commencement))
    notes = [prediction.error] if prediction.error else prediction.warnings
    if notes:
        _element(folder, "description", " ".join(notes))
    if prediction.error:
        return
    points = prediction.points
    _placemark(folder, "Flight path", "LineString", "\n".join(map(_coordinates, points)))
    _placemark(folder, "Start", "Point", _coordinates(points[0]))
    if prediction.apex is not None:
        _placemark(folder, "Apex", "Point", _coordinates(points[prediction.apex]))
    _placemark(folder, "End", "Point", _coordinates(points[-1]))


def render_kml(result):
    root = ElementTree.Element("kml", xmlns=_KML_NAMESPACE)
    document = _element(root, "Document")
    _element(document, "name", "Flight predictions")
    _element(document, "description", " ".join(result.attributions))
    for prediction in result.predictions:
        _folder(document, prediction)
    return _attachment(
        ElementTree.tostring(root, encoding="UTF-8", xml_declaration=True),
        "application/vnd.google-earth.kml+xml",
        result.parameters,
        "kml",
    )


RENDERERS = {"json": render_json, "csv": render_csv, "kml": render_kml}


def render_plan(result):
    def flight(planned):
        evaluation = planned.evaluation
        prediction = evaluation.prediction
        return PlanFlight(
            commence_datetime=format_timestamp(evaluation.commencement),
            parameters=evaluation.values,
            adjustment=planned.adjustment,
            rules=[PlanRuleResult(applied=o.applied) for o in evaluation.outcomes],
            trajectory=Trajectory(
                apex=prediction.apex,
                points=[
                    TrajectoryPoint(
                        datetime=format_timestamp(point.time),
                        latitude=point.latitude,
                        longitude=point.longitude,
                        altitude=point.altitude,
                    )
                    for point in prediction.points
                ],
            ),
        )

    return PlanResponse(
        datasets=result.datasets,
        summary=PlanSummary(
            launch_times=result.launch_times,
            skipped=result.skipped,
            evaluations=result.evaluations,
            matched=result.matched,
        ),
        warnings=result.warnings,
        output=PlanOutput(
            flights=[flight(planned) for planned in result.flights],
            attributions=result.attributions,
        ),
    )
