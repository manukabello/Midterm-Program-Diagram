// main.jsx — Three.js + GSAP High-Performance Viewer
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import gsap from 'gsap';

// --- Scene Setup ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050505);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 2000);
camera.position.set(50, 50, 100);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// --- Lighting ---
scene.add(new THREE.AmbientLight(0xffffff, 0.5));
const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
dirLight.position.set(100, 100, 50);
scene.add(dirLight);

// --- State Variables ---
let cloudMesh = null;
let programBoxes = [];
let originalPositions = [];
const dummy = new THREE.Object3D();

// --- GLB Loader ---
const loader = new GLTFLoader();

// IMPORTANT: Ensure your file is named scene.glb in the same folder
loader.load('./scene.glb', (gltf) => {
    const root = gltf.scene;
    const tempCloudNodes = [];

    // 1. Sort the 100+ nodes in your file
    root.traverse((node) => {
        if (node.isMesh) {
            // Heuristic: If it's a small geometry, it's part of the cloud
            // If it's larger or named 'Box', it's a program block
            if (node.scale.x > 0.5 || node.name.toLowerCase().includes('box')) {
                node.userData.originalScale = node.scale.clone();
                programBoxes.push(node);
                scene.add(node); // Keep program boxes as individual objects for clicking
            } else {
                tempCloudNodes.push(node);
            }
        }
    });

    // 2. Convert Cloud to InstancedMesh for Performance
    if (tempCloudNodes.length > 0) {
        const sharedGeo = tempCloudNodes[0].geometry.clone();
        const sharedMat = tempCloudNodes[0].material.clone();
        
        cloudMesh = new THREE.InstancedMesh(sharedGeo, sharedMat, tempCloudNodes.length);
        cloudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

        tempCloudNodes.forEach((node, i) => {
            node.updateWorldMatrix(true, false);
            cloudMesh.setMatrixAt(i, node.matrixWorld);
            
            // Store original position for the "un-explode" logic
            const pos = new THREE.Vector3();
            node.getWorldPosition(pos);
            originalPositions.push(pos);
        });

        cloudMesh.instanceMatrix.needsUpdate = true;
        scene.add(cloudMesh);
    }

    console.log(`Loaded ${programBoxes.length} boxes and ${tempCloudNodes.length} cloud elements.`);
});

// --- Explosion Logic (Ring Formation) ---
function explodeToBelt() {
    if (!cloudMesh) return;
    
    const count = cloudMesh.count;
    const radius = 80;

    for (let i = 0; i < count; i++) {
        // Calculate a random point in an Asteroid Belt (Ring)
        const angle = Math.random() * Math.PI * 2;
        const dist = radius + (Math.random() - 0.5) * 20; // Width of the belt
        const targetX = Math.cos(angle) * dist;
        const targetZ = Math.sin(angle) * dist;
        const targetY = (Math.random() - 0.5) * 10; // Thickness of the belt

        // Animation using GSAP
        const currentMatrix = new THREE.Matrix4();
        cloudMesh.getMatrixAt(i, currentMatrix);
        dummy.matrix.copy(currentMatrix);
        dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);

        gsap.to(dummy.position, {
            x: targetX,
            y: targetY,
            z: targetZ,
            duration: 2.5,
            ease: "expo.out",
            delay: Math.random() * 0.5, // Staggered explosion effect
            onUpdate: () => {
                dummy.updateMatrix();
                cloudMesh.setMatrixAt(i, dummy.matrix);
                cloudMesh.instanceMatrix.needsUpdate = true;
            }
        });
    }
}

// Key Press Trigger
window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'r') explodeToBelt();
});

// --- Interaction (Raycaster) ---
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

window.addEventListener('click', (event) => {
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(programBoxes);

    if (intersects.length > 0) {
        const selected = intersects[0].object;

        programBoxes.forEach(box => {
            box.material.transparent = true;
            if (box === selected) {
                gsap.to(box.material, { opacity: 1, duration: 0.5 });
                gsap.to(box.scale, { 
                    x: box.userData.originalScale.x * 1.5, 
                    y: box.userData.originalScale.y * 1.5, 
                    z: box.userData.originalScale.z * 1.5, 
                    duration: 0.5 
                });
                console.log("Selected Program:", box.name || "Unnamed Block");
            } else {
                gsap.to(box.material, { opacity: 0.1, duration: 0.5 });
                gsap.to(box.scale, { 
                    x: box.userData.originalScale.x, 
                    y: box.userData.originalScale.y, 
                    z: box.userData.originalScale.z, 
                    duration: 0.5 
                });
            }
        });

        // Make the cloud belt faint when focusing on a box
        if (cloudMesh) {
            cloudMesh.material.transparent = true;
            gsap.to(cloudMesh.material, { opacity: 0.05, duration: 0.5 });
        }
    } else {
        // Reset everything if clicking on empty space
        programBoxes.forEach(box => {
            gsap.to(box.material, { opacity: 1, duration: 0.5 });
            gsap.to(box.scale, { 
                x: box.userData.originalScale.x, 
                y: box.userData.originalScale.y, 
                z: box.userData.originalScale.z, 
                duration: 0.5 
            });
        });
        if (cloudMesh) gsap.to(cloudMesh.material, { opacity: 1, duration: 0.5 });
    }
});

// --- Resize and Render ---
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
}
animate();