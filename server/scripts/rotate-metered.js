require("dotenv").config();

const database = require("../database");
const metered = require("../services/metered");

async function main() {
    try {
        await database.init();

        const result = await metered.createCredential();

        console.log("Rotation result:", result);
    } catch (error) {
        console.error("Metered rotation failed:", error.message);
        process.exitCode = 1;
    } finally {
        await database.close();
    }
}

main();
