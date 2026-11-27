import { describe, it, expect } from 'vitest'
import { parseGitDiffHunks } from '../../src/codeAnalyzer/gitDiffAnalyzer'

describe('Git Diff Analyzer Hunk Parsing', () => {
  it('should parse unified git diff stdout into changed line ranges per file', () => {
    const diffStdout = `
diff --git a/src/UserController.java b/src/UserController.java
index 1234567..89abcdef 100644
--- a/src/UserController.java
+++ b/src/UserController.java
@@ -10,5 +12,10 @@ public class UserController {
+    public boolean login(String u, String p) {
+        return true;
+    }
@@ -30,2 +38,4 @@ public class UserController {
+    public void logout() {}
`

    const fileHunks = parseGitDiffHunks(diffStdout)

    expect(fileHunks).toHaveProperty('src/UserController.java')
    const hunks = fileHunks['src/UserController.java']
    expect(hunks).toHaveLength(2)

    expect(hunks[0]).toEqual({ startLine: 12, endLine: 21 })
    expect(hunks[1]).toEqual({ startLine: 38, endLine: 41 })
  })
})
