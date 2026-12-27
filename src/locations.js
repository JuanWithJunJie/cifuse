import {kotlinDiagnostic} from './gradle.js';
export function sourceLocations(text, {relativeOnly = true, diagnosticOnly = false} = {}) {
  const found = [];
  const allowed = path => !relativeOnly || !(path.startsWith('/') || /(?:^|\/)\.{1,2}(?:\/|$)/.test(path) || /^[A-Za-z]:/.test(path));
  // Match explicit Kotlin diagnostics first so the generic path regex cannot
  // mistake the latter half of a file URI (or a spaced path) for another file.
  const kotlin=[];
  for(const match of text.matchAll(/^[ \t]*(?:\d{4}-\d\d-\d\d[T ][\d:.]+Z?[ \t]*)?(?:##\[error\][ \t]*)?e:[^\r\n]*$/gm)){
    const location=kotlinDiagnostic(match[0].trim().replace(/^\d{4}-\d\d-\d\d[T ][\d:.]+Z?[ \t]*/,''));
    if(location)kotlin.push({start:match.index,end:match.index+match[0].length,location});
  }
  let next=0;
  const addKotlin=({location:{path,line,column}})=>{if(allowed(path))found.push({path,line,column});};
  for (const match of text.matchAll(/(?:File "([^"\n]+)", line (\d+)|(?<![\w@.\/\\-])((?:[A-Za-z]:[\\/])?[\w@.\/\\-]+\.[A-Za-z][\w]*)(?::(\d+)(?::(\d+))?|\((\d+)(?:,(\d+))?\)))/g)) {
    while(next<kotlin.length && kotlin[next].end<=match.index)addKotlin(kotlin[next++]);
    if(next<kotlin.length && kotlin[next].start<=match.index)continue;
    const path = (match[1] || match[3]).replaceAll('\\', '/').replace(/^\.\//, '');
    if(!allowed(path))continue;
    if (diagnosticOnly && !match[1]) {
      const prefix = text.slice(0, match.index).trimStart();
      if (!/^(?:##\[error\]\s*)?(?:(?:error|fatal):\s*)?$/i.test(prefix) && !/\bimported from\s+$/i.test(prefix)) continue;
    }
    found.push({path, line: Number(match[2] || match[4] || match[6]), column: Number(match[5] || match[7]) || null});
  }
  while(next<kotlin.length)addKotlin(kotlin[next++]);
  return found;
}
