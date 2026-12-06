import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4 } from 'three';
import { QR_CAMERA_GRACE_MS, CAMERA_SMOOTHING_MS, selectCameraReference, cameraSmoothingAlpha } from '../src/lib/qr-camera-reference.js';

test('SLAM confiável é a referência principal mesmo quando o QR acabou de ser lido', () => {
 const qr=new Matrix4().makeTranslation(1,2,3), slam=new Matrix4().makeTranslation(.1,.2,.3), output=new Matrix4();
 selectCameraReference({qrCamera:qr,qrAgeMs:80,tracking:true,stableCamera:slam,output});
 assert.deepEqual(output.elements,slam.elements);
});
test('QR recente é fallback durante inicialização ou perda do SLAM', () => {
 const qr=new Matrix4().makeTranslation(1,2,3), output=new Matrix4();
 assert.equal(selectCameraReference({qrCamera:qr,qrAgeMs:180,tracking:false,stableCamera:null,output}),output);
 assert.deepEqual(output.elements,qr.elements);
});
test('recuperação aguarda QR relocalizar o mapa', () => {
 const qr=new Matrix4().makeTranslation(1,2,3), slam=new Matrix4(), output=new Matrix4();
 selectCameraReference({qrCamera:qr,qrAgeMs:120,tracking:true,relockPending:true,stableCamera:slam,output});
 assert.deepEqual(output.elements,qr.elements);
});
test('não reutiliza pose antiga quando QR e SLAM não estão disponíveis', () => {
 const output=new Matrix4();
 assert.equal(selectCameraReference({qrCamera:new Matrix4(),qrAgeMs:QR_CAMERA_GRACE_MS+1,tracking:false,stableCamera:null,output}),null);
});
test('suavização é progressiva e independente da taxa de quadros', () => {
 const a=cameraSmoothingAlpha(16.667), b=cameraSmoothingAlpha(33.334);
 assert.ok(a>0&&a<1&&b>a&&b<1);
 assert.ok(Math.abs(b-(1-(1-a)**2))<.00001);
 assert.equal(cameraSmoothingAlpha(0),0);
 assert.ok(cameraSmoothingAlpha(1000)<1);
 assert.equal(CAMERA_SMOOTHING_MS,55);
});
