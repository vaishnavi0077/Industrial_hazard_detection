const fs = require("node:fs/promises");
const path = require("node:path");

const SNAPSHOT_DIRECTORY = path.resolve(
  __dirname,
  "../../uploads/incident_snapshots",
);
const JPEG_BASE64_PATTERN =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

async function saveIncidentSnapshot(eventId, snapshotBase64) {
  if (!JPEG_BASE64_PATTERN.test(snapshotBase64)) {
    const error = new Error("snapshot_base64 is not valid base64");
    error.statusCode = 400;
    throw error;
  }

  const image = Buffer.from(snapshotBase64, "base64");
  if (
    image.length < 4 ||
    image[0] !== 0xff ||
    image[1] !== 0xd8 ||
    image[2] !== 0xff
  ) {
    const error = new Error("snapshot_base64 must encode a JPEG image");
    error.statusCode = 400;
    throw error;
  }

  await fs.mkdir(SNAPSHOT_DIRECTORY, { recursive: true });
  const fileName = `${eventId}.jpg`;
  const filePath = path.join(SNAPSHOT_DIRECTORY, fileName);
  await fs.writeFile(filePath, image, { flag: "wx" });

  return {
    filePath,
    snapshotUrl: `/uploads/incident_snapshots/${fileName}`,
  };
}

async function removeIncidentSnapshot(eventId) {
  await fs.rm(path.join(SNAPSHOT_DIRECTORY, `${eventId}.jpg`), {
    force: true,
  });
}

module.exports = {
  removeIncidentSnapshot,
  saveIncidentSnapshot,
};
