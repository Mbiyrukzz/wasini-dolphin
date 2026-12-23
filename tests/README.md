# Tests

Tests with Node's built-in test runner. createTestClient() from @tylix/cli/testing calls your routes in-process, as a guest or as any user (client.get(url, { as: user })), with no server running. render() from the same module runs a .tyx component or page in jsdom, with the API answered by the test.

Command: `npm test`
