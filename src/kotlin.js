const annotation = /^##\[(?:error|warning)\]\s*/;
const failedTask = /^> Task\s+(:[^\s]*compile[A-Za-z0-9_]*Kotlin[A-Za-z0-9_]*)\s+FAILED\s*$/;
const kotlinModern = /^e:\s+(?:file:\/\/\/?)?(.+?):(\d+):(\d+):?\s+(.+)$/;
const kotlinLegacy = /^e:\s+(?:file:\/\/\/?)?(.+?):\s*\((\d+),\s*(\d+)\):?\s+(.+)$/;

function normalizePath(rawPath) {
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    decoded = rawPath;
  }
  return decoded.replaceAll('\\', '/').replace(/^\/+(?=[A-Za-z]:\/)/, '').replace(/^\/+/, '').replace(/^\.\//, '');
}

// Track Gradle :compile*Kotlin task failures and Kotlin compiler diagnostics (`e: file:///...`).
// The signature uses only the normalized message (no line/column/task) so identical errors
// aggregate across subprojects and stay unchanged when lines move.
export function kotlinReader() {
  let activeTask;
  return cleanLine => {
    const line = cleanLine.replace(annotation, '');
    const taskMatch = failedTask.exec(line);
    if (taskMatch) {
      const task = taskMatch[1];
      activeTask = undefined;
      return {
        task,
        detail: `Task ${task} FAILED`,
        evidence: line.slice(0, 1200)
      };
    }

    const activeHeader = /^> Task\s+(:[^\s]*compile[A-Za-z0-9_]*Kotlin[A-Za-z0-9_]*)\s*$/.exec(line);
    if (activeHeader) {
      activeTask = activeHeader[1];
      return undefined;
    }

    const match = kotlinModern.exec(line) ?? kotlinLegacy.exec(line);
    if (!match) return undefined;

    const path = normalizePath(match[1]);
    const lineNum = Number(match[2]);
    const colNum = Number(match[3]);
    const message = match[4].trim();
    if (!path || !message) return undefined;

    return {
      task: activeTask,
      path,
      line: lineNum,
      column: colNum,
      detail: message,
      evidence: `${path}:${lineNum}:${colNum} ${message}`.slice(0, 1200)
    };
  };
}
