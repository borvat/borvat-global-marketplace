/** Wait for THIS child to bind its own OS-assigned loopback port. Never accept
 * an older process merely because it happens to return a valid storefront. */
export function nitroOrigin(child) {
  return new Promise((resolve, reject) => {
    let line = "";
    const timer = setTimeout(
      () => finish(new Error("Nitro did not announce its loopback address")),
      10000,
    );
    function finish(error, url) {
      clearTimeout(timer);
      child.stdout.off("data", read);
      child.off("error", finish);
      child.off("exit", onExit);
      if (error) reject(error);
      else resolve(url);
    }
    function onExit() {
      finish(new Error("Local Nitro process exited before binding"));
    }
    function read(chunk) {
      line = (line + String(chunk)).slice(-4096);
      const match = line.match(
        /Listening on:\s+(http:\/\/127\.0\.0\.1:(\d{1,5}))\//,
      );
      if (match && Number(match[2]) > 0 && Number(match[2]) <= 65535)
        finish(null, match[1]);
    }
    child.once("exit", onExit);
    child.once("error", finish);
    child.stdout.on("data", read);
  });
}
