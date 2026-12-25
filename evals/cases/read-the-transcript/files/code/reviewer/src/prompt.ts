export const prompt = `Review this pull request at commit {sha}.

Look for correctness bugs, missing error handling, security problems, unclear names and missing tests. Give every finding a priority from P0 to P3, the file and line, what goes wrong and how to fix it. Finish by calling submit_review.`;
