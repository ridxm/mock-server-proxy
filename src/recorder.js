import fs from "fs/promises";
import path from "path";

export async function writeMock(dir, method, urlPath, json) {
  const segs = urlPath.split("/").filter(Boolean);
  
  if (segs.length === 0) {
    // Root path
    const file = path.join(dir, `${method.toLowerCase()}.json`);
    const pretty = JSON.stringify({ body: json }, null, 2);
    await fs.writeFile(file, pretty, "utf8");
    return file;
  } else if (segs.length === 1) {
    // Single segment path like /json
    const file = path.join(dir, `${segs[0]}.${method.toLowerCase()}.json`);
    const pretty = JSON.stringify({ body: json }, null, 2);
    await fs.writeFile(file, pretty, "utf8");
    return file;
  } else {
    // Multi-segment path like /users/123
    const folder = path.join(dir, ...segs.slice(0, -1));
    await fs.mkdir(folder, { recursive: true });
    const file = path.join(folder, `${segs[segs.length - 1]}.${method.toLowerCase()}.json`);
    const pretty = JSON.stringify({ body: json }, null, 2);
    await fs.writeFile(file, pretty, "utf8");
    return file;
  }
}
