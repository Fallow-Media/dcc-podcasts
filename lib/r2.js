const fs = require('fs');
const { S3Client, HeadObjectCommand } = require('@aws-sdk/client-s3');
const { Upload } = require('@aws-sdk/lib-storage');
const { r2 } = require('./config');

let client;
function s3() {
	if (!client) {
		client = new S3Client({
			region: 'auto',
			endpoint: r2.endpoint,
			credentials: { accessKeyId: r2.accessKeyId, secretAccessKey: r2.secretAccessKey },
		});
	}
	return client;
}

const publicUrl = key => `${r2.publicUrl}/${encodeURIComponent(key)}`;

/** Returns the object's size in bytes, or null if it doesn't exist. */
async function head(key) {
	try {
		const res = await s3().send(new HeadObjectCommand({ Bucket: r2.bucket, Key: key }));
		return res.ContentLength;
	} catch (err) {
		if (err.$metadata?.httpStatusCode === 404 || err.name === 'NotFound') return null;
		throw err;
	}
}

/** Streams a local file to R2 (multipart for large files). */
async function upload(filePath, key, contentType = 'audio/mpeg') {
	await new Upload({
		client: s3(),
		params: {
			Bucket: r2.bucket,
			Key: key,
			Body: fs.createReadStream(filePath),
			ContentType: contentType,
		},
	}).done();
}

module.exports = { head, upload, publicUrl };
