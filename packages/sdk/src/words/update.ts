// What a command opens with when npm holds a newer orivon-sdk than the one running.

/** The line itself; `how` is `updateByRunning` or `updateByNpx`. */
export const updateAvailable = (latest: string, current: string, how: string): string => `orivon-sdk ${latest} is on npm and this is ${current}: ${how}`
export const updateByRunning = (command: string): string => `run ${command} to update`
export const updateByNpx = (spec: string): string => `run it as npx ${spec} to use it`
