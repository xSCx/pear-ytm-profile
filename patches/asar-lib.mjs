import crypto from "node:crypto";
import fs from "node:fs";

const BLOCK_SIZE = 4 * 1024 * 1024; // 4 MiB, matches @electron/asar

function computeIntegrity(buffer) {
  const hash = crypto.createHash("sha256").update(buffer).digest("hex");
  const blocks = [];
  if (buffer.length === 0) {
    blocks.push(hash);
  } else {
    for (let offset = 0; offset < buffer.length; offset += BLOCK_SIZE) {
      const end = Math.min(offset + BLOCK_SIZE, buffer.length);
      blocks.push(
        crypto.createHash("sha256").update(buffer.subarray(offset, end)).digest("hex")
      );
    }
  }
  return {
    algorithm: "SHA256",
    hash,
    blockSize: BLOCK_SIZE,
    blocks,
  };
}

export function readAsarHeader(asarPath) {
  const fd = fs.openSync(asarPath, "r");
  try {
    const prefix = Buffer.alloc(16);
    fs.readSync(fd, prefix, 0, 16, 0);
    const p0 = prefix.readUInt32LE(0);
    const headerSize = prefix.readUInt32LE(4);
    const jsonLen = prefix.readUInt32LE(12);
    if (p0 !== 4) {
      throw new Error(`Unexpected ASAR pickle prefix: ${p0}`);
    }
    const rawJson = Buffer.alloc(jsonLen);
    fs.readSync(fd, rawJson, 0, jsonLen, 16);
    const header = JSON.parse(rawJson.toString("utf8"));
    const headerHash = crypto.createHash("sha256").update(rawJson).digest("hex");
    return {
      header,
      headerSize,
      jsonLen,
      baseOffset: 8 + headerSize,
      headerHash,
    };
  } finally {
    fs.closeSync(fd);
  }
}

export function getNode(header, relPath) {
  const parts = relPath.split("/").filter(Boolean);
  let cur = header;
  for (const part of parts) {
    if (!cur || !cur.files || !(part in cur.files)) return null;
    cur = cur.files[part];
  }
  return cur;
}

export function setNode(header, relPath, nodeValue) {
  const parts = relPath.split("/").filter(Boolean);
  let cur = header;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!cur.files) cur.files = {};
    if (!cur.files[part]) cur.files[part] = { files: {} };
    cur = cur.files[part];
  }
  if (!cur.files) cur.files = {};
  cur.files[parts[parts.length - 1]] = nodeValue;
}

export function readAsarFile(asarPath, relPath) {
  const { header, baseOffset } = readAsarHeader(asarPath);
  const node = getNode(header, relPath);
  if (!node || "files" in node) {
    throw new Error(`ASAR file not found: ${relPath}`);
  }
  if (node.unpacked) {
    throw new Error(`ASAR file is unpacked, not inline: ${relPath}`);
  }
  const buf = Buffer.alloc(node.size);
  const fd = fs.openSync(asarPath, "r");
  try {
    fs.readSync(fd, buf, 0, node.size, baseOffset + Number(node.offset));
  } finally {
    fs.closeSync(fd);
  }
  return buf;
}

/**
 * Surgically updates or inserts files into an existing ASAR archive while
 * preserving every untouched file, executable flag, symlink, and unpacked entry.
 *
 * @param {string} srcAsarPath
 * @param {string} destAsarPath
 * @param {Map<string, Buffer>} replacements  relPath -> Buffer
 * @returns {{ headerHash: string, totalPackedFiles: number, totalBytes: number }}
 */
export function patchAsar(srcAsarPath, destAsarPath, replacements) {
  const { header, baseOffset } = readAsarHeader(srcAsarPath);
  const newHeader = structuredClone(header);

  for (const [relPath, buf] of replacements.entries()) {
    const existing = getNode(newHeader, relPath);
    if (existing && "files" in existing) {
      throw new Error(`Cannot overwrite directory with file: ${relPath}`);
    }
    const meta = existing ? { ...existing } : {};
    delete meta.unpacked;
    meta.size = buf.length;
    meta.offset = "0";
    meta.integrity = computeIntegrity(buf);
    setNode(newHeader, relPath, meta);
  }

  const packedEntries = [];
  function walk(node, prefix = "") {
    if (!node.files) return;
    for (const [name, child] of Object.entries(node.files)) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if ("files" in child) {
        walk(child, rel);
      } else if (!child.unpacked && !("link" in child)) {
        const origNode = getNode(header, rel);
        packedEntries.push({
          rel,
          node: child,
          replacement: replacements.get(rel) || null,
          origOffset: origNode && !origNode.unpacked ? Number(origNode.offset) : null,
          origSize: origNode && !origNode.unpacked ? Number(origNode.size) : null,
        });
      }
    }
  }
  walk(newHeader);

  let cursor = 0;
  for (const entry of packedEntries) {
    entry.node.offset = String(cursor);
    const size = entry.replacement ? entry.replacement.length : entry.origSize;
    entry.node.size = size;
    cursor += size;
  }

  const rawJson = Buffer.from(JSON.stringify(newHeader), "utf8");
  const jsonLen = rawJson.length;
  const padLen = (4 - (jsonLen % 4)) % 4;
  const padding = Buffer.alloc(padLen, 0);
  const strPickleSize = 4 + jsonLen + padLen;
  const headerSize = strPickleSize + 4;

  const prefix = Buffer.alloc(16);
  prefix.writeUInt32LE(4, 0);
  prefix.writeUInt32LE(headerSize, 4);
  prefix.writeUInt32LE(strPickleSize, 8);
  prefix.writeUInt32LE(jsonLen, 12);

  const headerHash = crypto.createHash("sha256").update(rawJson).digest("hex");

  const srcFd = fs.openSync(srcAsarPath, "r");
  const destFd = fs.openSync(destAsarPath, "w");
  try {
    fs.writeSync(destFd, prefix);
    fs.writeSync(destFd, rawJson);
    if (padLen > 0) fs.writeSync(destFd, padding);

    const copyBuf = Buffer.allocUnsafe(1024 * 1024);
    for (const entry of packedEntries) {
      if (entry.replacement) {
        fs.writeSync(destFd, entry.replacement);
      } else {
        let remaining = entry.origSize;
        let readPos = baseOffset + entry.origOffset;
        while (remaining > 0) {
          const chunk = Math.min(remaining, copyBuf.length);
          const bytesRead = fs.readSync(srcFd, copyBuf, 0, chunk, readPos);
          if (bytesRead <= 0) {
            throw new Error(`Unexpected EOF copying ${entry.rel}`);
          }
          fs.writeSync(destFd, copyBuf, 0, bytesRead);
          readPos += bytesRead;
          remaining -= bytesRead;
        }
      }
    }
  } finally {
    fs.closeSync(srcFd);
    fs.closeSync(destFd);
  }

  return {
    headerHash,
    totalPackedFiles: packedEntries.length,
    totalBytes: 8 + headerSize + cursor,
  };
}
