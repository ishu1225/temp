const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

// --- Configuration ---
// !! IMPORTANT: Replace with your actual MongoDB connection string !!
const dbURI = 'mongodb+srv://suryanshshuklahere:jStjtH6x0mRz8ijf@face-login.dkudog9.mongodb.net/?retryWrites=true&w=majority&appName=face-login';
const ADMIN_USERNAME = 'microsoft'; // The username of the user you want to make an admin
const ADMIN_PASSWORD = 'password'; // The new password for the admin

// --- Script Logic ---
async function createAdmin() {
    try {
        await mongoose.connect(dbURI);
        console.log('MongoDB connected.');

        const User = mongoose.model('User', new mongoose.Schema({
            username: String,
            password: String,
            faceDescriptor: [Number],
            role: String
        }));

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(ADMIN_PASSWORD, salt);

        const result = await User.updateOne(
            { username: ADMIN_USERNAME },
            { $set: { password: hashedPassword, role: 'admin' } }
        );

        if (result.matchedCount === 0) {
            console.log(`Error: User '${ADMIN_USERNAME}' not found.`);
        } else {
            console.log(`Successfully updated '${ADMIN_USERNAME}' to an admin role.`);
        }

    } catch (error) {
        console.error('An error occurred:', error);
    } finally {
        await mongoose.disconnect();
        console.log('MongoDB disconnected.');
    }
}

createAdmin();