"use strict";

// Dependencies
const path = require("path"); // URI and local file paths

// Utility Modules
const utilityModulesPath = path.join(__dirname, "..", "utilityModules");
const logger = require(path.join(utilityModulesPath, "logger.js"));
const loginUtils = require(path.join(utilityModulesPath, "loginUtils.js"));

// Privacy Policy Logic
exports.getPrivacyPolicyPage = async function(req, res, next)
{
    try
    {
        // See if the user is already logged in to determine what to show them on the privacy policy page
        const isUserLoggedIn = await loginUtils.isUserLoggedIn(req, res);

        const privacyPageData = {
            isAwaitingLogin: !isUserLoggedIn
        };

        // Render the privacy policy page that the user can read
        res.location("/privacy");
        res.render("privacy", privacyPageData);
    }
    catch (error)
    {
        logger.logError(`Failed to get privacy policy page: ${error.message}`);
        next(error);
    }
};
