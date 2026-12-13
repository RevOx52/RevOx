require("dotenv").config();

const nodemailer = require("nodemailer");

module.exports = async function sendCode(email, code) {
    const user = process.env.GMAIL_USER;
    const appPassword = process.env.GMAIL_APP_PASSWORD;

    if (!user || !appPassword) {
        throw new Error("Gmail SMTP credentials are not configured");
    }

    const transporter = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: {
            user,
            pass: appPassword.replace(/\s/g, "")
        }
    });

    const result = await transporter.sendMail({
        from: `RevOx <${user}>`,
        to: email,
        subject: "RevOx verification code",
        text: `Your RevOx verification code: ${code}`
    });

    console.log("Verification email sent through Gmail");
    return result;
};
