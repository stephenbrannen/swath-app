// Copies the published site into _site/. CI checks that folder and deploys that same folder, so
// what passes the checks is exactly what goes live.
//
// Only web files that git tracks are published, outside scripts/, node_modules/ and dot folders. So
// notes in Markdown, tooling and package files stay off the site. Add an extension here before using a new kind of file on a page; the check then catches
// any page that links to a file this leaves out.
import { execFileSync } from "node:child_process";
import { copyFileSync, lstatSync, mkdirSync, rmSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "_site");
const published = new Set([".html", ".css", ".png", ".jpg", ".jpeg", ".webp", ".svg", ".ico", ".mp4", ".webm", ".xml", ".txt"]);
// Pages never serves a path that starts with a dot, so publishing one would only hide a broken link.
const tooling = /^(scripts|node_modules)\/|(^|\/)\./;

const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
  .split("\0")
  .filter((file) => (file === "CNAME" || published.has(extname(file).toLowerCase())) && !tooling.test(file));

rmSync(out, { recursive: true, force: true });
for (const file of files) {
  // A symlink could publish any file on the build machine.
  if (lstatSync(join(root, file)).isSymbolicLink()) {
    console.error(`${file} is a symlink; publish a real file instead.`);
    process.exit(1);
  }
  mkdirSync(dirname(join(out, file)), { recursive: true });
  copyFileSync(join(root, file), join(out, file));
}
console.log(`Copied ${files.length} files to _site/.`);
