const crypto = require("crypto");

exports.handler = async (event) => {
  const request = event.Records[0].cf.request;
  const body = request.body;
  if (body && body.data && !body.inputTruncated) {
    const bytes = Buffer.from(body.data, body.encoding === "base64" ? "base64" : "utf8");
    request.headers["x-amz-content-sha256"] = [
      {
        key: "x-amz-content-sha256",
        value: crypto.createHash("sha256").update(bytes).digest("hex"),
      },
    ];
  }
  return request;
};
