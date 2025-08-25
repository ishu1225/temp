const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const tf = require('@tensorflow/tfjs-node');
const faceapi = require('face-api.js');
const { Canvas, Image, ImageData } = require('canvas');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-and-long-key-that-is-not-easy-to-guess';

faceapi.env.monkeyPatch({ Canvas, Image, ImageData });
app.use(cors());
app.use(express.json({ limit: '50mb' }));
// Serve client static assets (HTML, CSS, JS, models)
app.use(express.static(path.join(__dirname, '../client')));
app.use('/admin', express.static(path.join(__dirname, '../client/admin')));

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);

const upload = multer({ storage: multer.memoryStorage() });

const dbURI = process.env.MONGODB_URI || 'mongodb+srv://suryanshshuklahere:jStjtH6x0mRz8ijf@face-login.dkudog9.mongodb.net/?retryWrites=true&w=majority&appName=face-login';
mongoose.connect(dbURI).then(() => console.log('MongoDB connected successfully.')).catch(err => console.error('MongoDB connection error:', err));

const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    password: { type: String, required: false },
    faceDescriptor: { type: [Number], required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' }
});
const User = mongoose.model('User', userSchema);

const fileSchema = new mongoose.Schema({
    filename: { type: String, required: true },
    storedFilename: { type: String, required: true },
    path: { type: String, required: true },
    mimetype: { type: String, required: true },
    size: { type: Number, required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    keyHash: { type: String, required: true },
    iv: { type: String, required: true },
    authTag: { type: String, required: false }, // GCM authentication tag (hex)
    createdAt: { type: Date, default: Date.now }
});
const File = mongoose.model('File', fileSchema);

async function loadModels() {
    console.log("Loading Face-API models...");
    await faceapi.nets.ssdMobilenetv1.loadFromDisk('./models');
    await faceapi.nets.faceLandmark68Net.loadFromDisk('./models');
    await faceapi.nets.faceRecognitionNet.loadFromDisk('./models');
    console.log("Models loaded.");
}
loadModels();

const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    let token = authHeader && authHeader.split(' ')[1];
    if (!token && req.query.token) token = req.query.token;
    if (token == null) return res.sendStatus(401);
    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.sendStatus(403);
        req.user = user;
        next();
    });
};

const authenticateAdmin = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (token == null) return res.sendStatus(401);
    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err || user.role !== 'admin') return res.sendStatus(403);
        req.user = user;
        next();
    });
};

app.post('/register', async (req, res) => {
    try {
        const { username, imageData } = req.body;
        const existingUser = await User.findOne({ username });
        if (existingUser) return res.status(400).json({ status: 'error', message: 'Username already exists.' });
        const buffer = Buffer.from(imageData.replace(/^data:image\/jpeg;base64,/, ''), 'base64');
        const image = tf.node.decodeImage(buffer, 3);
        const detection = await faceapi.detectSingleFace(image).withFaceLandmarks().withFaceDescriptor();
        tf.dispose(image);
        if (!detection) return res.status(400).json({ status: 'error', message: 'No face detected in the image.' });
        const newUser = new User({ username, faceDescriptor: Array.from(detection.descriptor) });
        await newUser.save();
        console.log(`User ${username} saved to database.`);
        res.status(201).json({ status: 'success', message: 'User registered successfully!' });
    } catch (error) {
        console.error("Error during registration:", error);
        res.status(500).json({ status: 'error', message: 'An internal server error occurred.' });
    }
});

app.post('/login', async (req, res) => {
    try {
        const { imageData } = req.body;
        const buffer = Buffer.from(imageData.replace(/^data:image\/jpeg;base64,/, ''), 'base64');
        const image = tf.node.decodeImage(buffer, 3);
        const detection = await faceapi.detectSingleFace(image).withFaceLandmarks().withFaceDescriptor();
        tf.dispose(image);
        if (!detection) return res.status(400).json({ status: 'error', message: 'No face detected in login image.' });
        const loginDescriptor = detection.descriptor;
        const registeredUsers = await User.find({ faceDescriptor: { $exists: true, $ne: [] } });
        const labeledFaceDescriptors = registeredUsers.map(user => new faceapi.LabeledFaceDescriptors(user.username, [Float32Array.from(user.faceDescriptor)]));
        const faceMatcher = new faceapi.FaceMatcher(labeledFaceDescriptors, 0.6);
        const bestMatch = faceMatcher.findBestMatch(loginDescriptor);
        if (bestMatch.label === 'unknown') return res.status(401).json({ status: 'error', message: 'Authentication failed: Face not recognized.' });
        const matchedUser = registeredUsers.find(user => user.username === bestMatch.label);
        const token = jwt.sign({ id: matchedUser._id, username: matchedUser.username, role: matchedUser.role }, JWT_SECRET, { expiresIn: '1h' });
        console.log(`Login successful for user: ${matchedUser.username}`);
        res.json({ status: 'success', message: 'Login successful!', token });
    } catch (error) {
        console.error("Error during login:", error);
        res.status(500).json({ status: 'error', message: 'An internal server error occurred.' });
    }
});

app.post('/login/password', async (req, res) => {
    try {
        const { username, password } = req.body;
        const user = await User.findOne({ username });
        if (!user || !user.password) return res.status(400).json({ status: 'error', message: 'Invalid username or password' });
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) return res.status(400).json({ status: 'error', message: 'Invalid username or password' });
        const token = jwt.sign({ id: user._id, username: user.username, role: user.role }, JWT_SECRET, { expiresIn: '1h' });
        res.json({ status: 'success', message: 'Login successful!', token });
    } catch (error) {
        console.error("Error during password login:", error);
        res.status(500).json({ status: 'error', message: 'An internal server error occurred.' });
    }
});

app.get('/api/profile', authenticateToken, (req, res) => {
    res.json({ status: 'success', user: req.user });
});

app.get('/api/admin/users', authenticateAdmin, async (req, res) => {
    const users = await User.find().select('username role _id');
    res.json(users);
});

app.delete('/api/admin/users/:id', authenticateAdmin, async (req, res) => {
    try {
        const userToDelete = await User.findById(req.params.id);
        if (userToDelete) {
            const files = await File.find({ owner: userToDelete._id });
            for (const file of files) {
                fs.unlink(file.path, (err) => {
                    if (err) console.error("Failed to delete user file from storage:", file.path);
                });
            }
            await File.deleteMany({ owner: userToDelete._id });
        }
        await User.findByIdAndDelete(req.params.id);
        res.json({ status: 'success', message: 'User and their files deleted successfully.' });
    } catch (error) {
        res.status(500).json({ status: 'error', message: 'Failed to delete user.' });
    }
});

const fileRoutes = express.Router();
fileRoutes.use(authenticateToken);

fileRoutes.get('/', async (req, res) => {
    try {
        const userFiles = await File.find({ owner: req.user.id }).sort({ createdAt: -1 });
        res.json({ status: 'success', files: userFiles });
    } catch (error) {
        console.error(error);
        res.status(500).json({ status: 'error', message: 'Failed to retrieve files.' });
    }
});

// FIX: This endpoint has been corrected
fileRoutes.post('/upload', upload.array('files', 1), async (req, res) => {
    try {
        const { fileKey } = req.body;
        const file = req.files ? req.files[0] : null; // Get the file from req.files array

        if (!file) return res.status(400).json({ status: 'error', message: 'No file uploaded.' });
        if (!fileKey) return res.status(400).json({ status: 'error', message: 'Encryption key is required.' });

        const iv = crypto.randomBytes(16);
        const derivedKey = crypto.scryptSync(fileKey, 'salt', 32);
        const cipher = crypto.createCipheriv('aes-256-gcm', derivedKey, iv);
        const encryptedFile = Buffer.concat([cipher.update(file.buffer), cipher.final()]);
        const authTag = cipher.getAuthTag();
        
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const storedFilename = uniqueSuffix + path.extname(file.originalname);
        const filePath = path.join(uploadsDir, storedFilename);
        fs.writeFileSync(filePath, encryptedFile);

        const keyHash = await bcrypt.hash(fileKey, 10);

        const newFile = new File({
            filename: file.originalname,
            storedFilename: storedFilename,
            path: filePath,
            mimetype: file.mimetype,
            size: encryptedFile.length,
            owner: req.user.id,
            keyHash: keyHash,
            iv: iv.toString('hex'),
            authTag: authTag.toString('hex')
        });
        await newFile.save();
        
        res.status(201).json({ status: 'success', message: 'File encrypted and uploaded successfully!' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ status: 'error', message: 'Server error during upload.' });
    }
});

fileRoutes.post('/download/:fileId', async (req, res) => {
    try {
        const { fileKey } = req.body;
        if (!fileKey) return res.status(400).json({ message: 'Encryption key is required.' });
        const file = await File.findById(req.params.fileId);
        if (!file || file.owner.toString() !== req.user.id) return res.status(404).json({ message: 'File not found or access denied.' });
        const keyIsValid = await bcrypt.compare(fileKey, file.keyHash);
        if (!keyIsValid) return res.status(403).json({ message: 'Invalid encryption key.' });
        if (!file.authTag) {
            return res.status(422).json({ message: 'This file was uploaded before an encryption fix and cannot be decrypted. Please re-upload the original file.' });
        }
        const encryptedFile = fs.readFileSync(file.path);
        const iv = Buffer.from(file.iv, 'hex');
        const derivedKey = crypto.scryptSync(fileKey, 'salt', 32);
        const decipher = crypto.createDecipheriv('aes-256-gcm', derivedKey, iv);
        if (file.authTag) {
            decipher.setAuthTag(Buffer.from(file.authTag, 'hex'));
        }
        const decryptedFile = Buffer.concat([decipher.update(encryptedFile), decipher.final()]);
        res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
        res.setHeader('Content-Type', file.mimetype);
        res.send(decryptedFile);
    } catch (error) {
        console.error(error);
        res.status(500).json({ status: 'error', message: 'Server error during download.' });
    }
});

fileRoutes.post('/delete/:fileId', async (req, res) => {
    try {
        const { fileKey } = req.body;
        if (!fileKey) return res.status(400).json({ message: 'Encryption key is required.' });
        const file = await File.findById(req.params.fileId);
        if (!file || file.owner.toString() !== req.user.id) return res.status(404).json({ message: 'File not found or access denied.' });
        const keyIsValid = await bcrypt.compare(fileKey, file.keyHash);
        if (!keyIsValid) return res.status(403).json({ message: 'Invalid encryption key.' });
        fs.unlink(file.path, async (err) => {
            if (err) {
                console.error("Failed to delete physical file:", err);
                return res.status(500).json({ status: 'error', message: 'Failed to delete file from storage.' });
            }
            await File.findByIdAndDelete(req.params.fileId);
            res.json({ status: 'success', message: 'File deleted successfully.' });
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ status: 'error', message: 'Failed to delete file.' });
    }
});

app.use('/api/files', fileRoutes);

app.listen(PORT, () => {
    console.log(`Server started on http://localhost:${PORT}`);
});