"use strict";

// Dependencies
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { after, before, describe, it } = require("node:test");

// Test Constants
const httpOkStatus = 200;
const pollIntervalMs = 50;
const serverStartupTimeoutMs = 5000;
const testPortFallback = 0;

// Helper Functions
function getAvailablePort()
{
    return new Promise((resolve, reject) =>
    {
        const probeServer = net.createServer();
        probeServer.on("error", reject);
        probeServer.listen(testPortFallback, "127.0.0.1", () =>
        {
            const addressInfo = probeServer.address();
            const availablePort = addressInfo.port;
            probeServer.close(closeErr =>
            {
                if (closeErr)
                {
                    reject(closeErr);
                    return;
                }

                resolve(availablePort);
            });
        });
    });
}

function fetchHttpResponse(port, requestPath)
{
    return new Promise((resolve, reject) =>
    {
        const requestOptions = {
            hostname: "127.0.0.1",
            method: "GET",
            path: requestPath,
            port: port
        };

        const req = http.request(requestOptions, res =>
        {
            let responseBody = "";
            res.on("data", chunk =>
            {
                responseBody += chunk;
            });
            res.on("end", () =>
            {
                resolve({
                    body: responseBody,
                    statusCode: res.statusCode
                });
            });
        });

        req.on("error", reject);
        req.end();
    });
}

async function waitForServerReady(port)
{
    const deadline = Date.now() + serverStartupTimeoutMs;
    while (Date.now() < deadline)
    {
        try
        {
            await fetchHttpResponse(port, "/");
            return;
        }
        catch (err)
        {
            await new Promise(resolve =>
            {
                setTimeout(resolve, pollIntervalMs);
            });
        }
    }

    throw new Error(`Timed out waiting for server on port ${port}`);
}

// Privacy Policy Tests
describe("Privacy Policy page and visibility", () =>
{
    let serverPort = 0;
    let serverProcess = null;

    before(async() =>
    {
        serverPort = await getAvailablePort();
        const repoRoot = path.join(__dirname, "..");

        serverProcess = spawn(process.execPath, ["index.js"], {
            cwd: repoRoot,
            env: {
                ...process.env,
                COOKIE_KEY: "test-cookie-signing-key",
                NODE_ENV: "production",
                PORT: String(serverPort)
            },
            stdio: "ignore"
        });

        await waitForServerReady(serverPort);
    });

    after(() =>
    {
        if (serverProcess)
        {
            serverProcess.kill();
        }
    });

    it("serves the privacy policy page at /privacy", async() =>
    {
        const response = await fetchHttpResponse(serverPort, "/privacy");

        assert.equal(response.statusCode, httpOkStatus);
        assert.match(response.body, /Privacy Policy/i);
        assert.match(response.body, /Spotify/i);
        assert.match(response.body, /does not store|never retained/i);
        assert.match(response.body, /admin@jamms\.app/);
        assert.match(response.body, /https:\/\/github\.com\/iansantagata\/jamms/i);
    });

    it("links to the privacy policy in the shared layout footer on landing and FAQ pages", async() =>
    {
        const landingResponse = await fetchHttpResponse(serverPort, "/");
        assert.equal(landingResponse.statusCode, httpOkStatus);
        assert.match(landingResponse.body, /href="\/privacy"/);

        const faqResponse = await fetchHttpResponse(serverPort, "/faq");
        assert.equal(faqResponse.statusCode, httpOkStatus);
        assert.match(faqResponse.body, /href="\/privacy"/);
    });

    it("renders privacy view with logged-in vs logged-out navigation state", async() =>
    {
        const loginUtilsPath = path.join(__dirname, "..", "modules", "utilityModules", "loginUtils.js");
        const loginUtils = require(loginUtilsPath);
        const privacyModulePath = path.join(__dirname, "..", "modules", "requestModules", "privacy.js");
        const privacyModule = require(privacyModulePath);

        const originalIsUserLoggedIn = loginUtils.isUserLoggedIn;

        try
        {
            const recordedCalls = [];
            const mockRes = {
                location(routeLocation)
                {
                    recordedCalls.push({
                        routeLocation: routeLocation,
                        type: "location"
                    });
                },
                render(viewName, viewData)
                {
                    recordedCalls.push({
                        type: "render",
                        viewData: viewData,
                        viewName: viewName
                    });
                }
            };

            loginUtils.isUserLoggedIn = () => Promise.resolve(false);
            await privacyModule.getPrivacyPolicyPage({}, mockRes, () => {});
            assert.deepEqual(recordedCalls, [
                {
                    routeLocation: "/privacy",
                    type: "location"
                },
                {
                    type: "render",
                    viewData: {
                        isAwaitingLogin: true
                    },
                    viewName: "privacy"
                }
            ]);

            recordedCalls.length = 0;
            loginUtils.isUserLoggedIn = () => Promise.resolve(true);
            await privacyModule.getPrivacyPolicyPage({}, mockRes, () => {});
            assert.deepEqual(recordedCalls, [
                {
                    routeLocation: "/privacy",
                    type: "location"
                },
                {
                    type: "render",
                    viewData: {
                        isAwaitingLogin: false
                    },
                    viewName: "privacy"
                }
            ]);

            const forwardedErrors = [];
            const expectedError = new Error("login check failed");
            loginUtils.isUserLoggedIn = () => Promise.reject(expectedError);
            await privacyModule.getPrivacyPolicyPage({}, mockRes, err =>
            {
                forwardedErrors.push(err);
            });
            assert.deepEqual(forwardedErrors, [expectedError]);
        }
        finally
        {
            loginUtils.isUserLoggedIn = originalIsUserLoggedIn;
        }
    });
});
