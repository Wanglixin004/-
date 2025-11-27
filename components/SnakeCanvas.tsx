import React, { useEffect, useRef, useState, useCallback } from 'react';
import { FilesetResolver, HandLandmarker } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0/+esm";
import { GameState, Point, SnakeSegment } from '../types';

// Game Constants
const SEGMENT_DISTANCE = 8; // Closer segments for smoother "solid" look
const INITIAL_LENGTH = 20;
const APPLE_RADIUS = 12;
const HEAD_RADIUS = 16;
const BODY_RADIUS = 14;
const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 720;

export const SnakeCanvas: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>(GameState.LOADING);
  const [score, setScore] = useState(0);
  
  // Refs for Game Loop access (avoids stale closures)
  const gameStateRef = useRef<GameState>(GameState.LOADING);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // Game State Refs
  const snakeRef = useRef<SnakeSegment[]>([]);
  const appleRef = useRef<Point>({ x: 0, y: 0 });
  const fingerPosRef = useRef<Point>({ x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 });
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const requestRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);

  // Sync state to ref for the game loop
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  const spawnApple = useCallback(() => {
    const margin = 50;
    appleRef.current = {
      x: margin + Math.random() * (CANVAS_WIDTH - margin * 2),
      y: margin + Math.random() * (CANVAS_HEIGHT - margin * 2)
    };
  }, []);

  const resetGame = useCallback(() => {
    const centerX = CANVAS_WIDTH / 2;
    const centerY = CANVAS_HEIGHT / 2;
    const newSnake: SnakeSegment[] = [];
    
    // Create initial snake vertically
    for (let i = 0; i < INITIAL_LENGTH; i++) {
      newSnake.push({
        x: centerX,
        y: centerY + (i * SEGMENT_DISTANCE),
        id: i
      });
    }
    
    snakeRef.current = newSnake;
    fingerPosRef.current = { x: centerX, y: centerY };
    setScore(0);
    spawnApple();
  }, [spawnApple]);

  // Linear interpolation for smooth movement
  const lerp = (start: number, end: number, t: number) => {
    return start * (1 - t) + end * t;
  };

  const gameLoop = (time: number) => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const landmarker = handLandmarkerRef.current;
    
    if (!video || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Draw Video Background (Mirrored)
    ctx.save();
    ctx.translate(CANVAS_WIDTH, 0);
    ctx.scale(-1, 1);
    if (video.readyState >= 1) {
      ctx.drawImage(video, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }
    ctx.restore();

    // 2. Detect Hand (Throttle by video frame)
    if (landmarker && video.readyState >= 2 && video.currentTime !== lastVideoTimeRef.current) {
       lastVideoTimeRef.current = video.currentTime;
       const startTimeMs = performance.now();
       const results = landmarker.detectForVideo(video, startTimeMs);
       
       if (results.landmarks && results.landmarks.length > 0) {
         const indexTip = results.landmarks[0][8];
         
         // Mirror X coordinate because we flipped the video
         const targetX = (1 - indexTip.x) * CANVAS_WIDTH;
         const targetY = indexTip.y * CANVAS_HEIGHT;
         
         // Smoothly interpolate finger position
         fingerPosRef.current.x = lerp(fingerPosRef.current.x, targetX, 0.4);
         fingerPosRef.current.y = lerp(fingerPosRef.current.y, targetY, 0.4);
       }
    }

    // 3. Game Logic & Rendering (Only if playing)
    if (gameStateRef.current === GameState.PLAYING) {
      const snake = snakeRef.current;
      const finger = fingerPosRef.current;
      const apple = appleRef.current;

      // --- Physics ---
      const head = snake[0];
      // Head follows finger smoothly
      head.x = lerp(head.x, finger.x, 0.2); 
      head.y = lerp(head.y, finger.y, 0.2);

      // Body segments follow previous segment
      for (let i = 1; i < snake.length; i++) {
        const curr = snake[i];
        const prev = snake[i - 1];
        
        const dx = prev.x - curr.x;
        const dy = prev.y - curr.y;
        const dist = Math.hypot(dx, dy);
        
        // Pull closer if too far
        if (dist > SEGMENT_DISTANCE) {
          const angle = Math.atan2(dy, dx);
          const tx = prev.x - Math.cos(angle) * SEGMENT_DISTANCE;
          const ty = prev.y - Math.sin(angle) * SEGMENT_DISTANCE;
          
          curr.x = lerp(curr.x, tx, 0.6);
          curr.y = lerp(curr.y, ty, 0.6);
        }
      }

      // --- Collision ---
      const distToApple = Math.hypot(head.x - apple.x, head.y - apple.y);
      if (distToApple < HEAD_RADIUS + APPLE_RADIUS) {
        setScore(s => s + 10);
        spawnApple();
        
        // Grow Snake
        const tail = snake[snake.length - 1];
        for(let k=0; k<4; k++) {
            snake.push({
              x: tail.x,
              y: tail.y,
              id: snake.length + k
            });
        }
      }

      // --- Rendering ---
      
      // Draw Apple
      ctx.shadowBlur = 15;
      ctx.shadowColor = '#ef4444'; 
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(apple.x, apple.y, APPLE_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Draw Snake (Tail to Head for proper overlap)
      for (let i = snake.length - 1; i >= 0; i--) {
        const segment = snake[i];
        const isHead = i === 0;
        
        ctx.beginPath();
        
        if (isHead) {
          // Head Style
          ctx.fillStyle = '#4ade80'; 
          ctx.shadowBlur = 20;
          ctx.shadowColor = 'rgba(74, 222, 128, 0.6)';
          ctx.arc(segment.x, segment.y, HEAD_RADIUS, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;

          // Eyes logic
          const lookTarget = snake[Math.min(2, snake.length-1)] || segment;
          const dx = segment.x - lookTarget.x;
          const dy = segment.y - lookTarget.y;
          // If stationary, default angle is -PI/2 (up) or 0
          const angle = (Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1) ? -Math.PI/2 : Math.atan2(dy, dx);

          ctx.fillStyle = 'white';
          const eyeOffset = 6;
          const eyeSize = 5;
          
          // Left Eye
          ctx.beginPath();
          ctx.arc(
            segment.x + Math.cos(angle - 0.6) * eyeOffset,
            segment.y + Math.sin(angle - 0.6) * eyeOffset,
            eyeSize, 0, Math.PI*2
          );
          ctx.fill();
          
          // Right Eye
          ctx.beginPath();
          ctx.arc(
            segment.x + Math.cos(angle + 0.6) * eyeOffset,
            segment.y + Math.sin(angle + 0.6) * eyeOffset,
            eyeSize, 0, Math.PI*2
          );
          ctx.fill();
          
          // Pupils
          ctx.fillStyle = 'black';
          const pupilSize = 2.5;
          const pupilOffset = 2;
          
          ctx.beginPath();
          ctx.arc(
            segment.x + Math.cos(angle - 0.6) * eyeOffset + Math.cos(angle)*pupilOffset,
            segment.y + Math.sin(angle - 0.6) * eyeOffset + Math.sin(angle)*pupilOffset,
            pupilSize, 0, Math.PI*2
          );
          ctx.fill();
          
          ctx.beginPath();
          ctx.arc(
            segment.x + Math.cos(angle + 0.6) * eyeOffset + Math.cos(angle)*pupilOffset,
            segment.y + Math.sin(angle + 0.6) * eyeOffset + Math.sin(angle)*pupilOffset,
            pupilSize, 0, Math.PI*2
          );
          ctx.fill();

        } else {
          // Body Style with border for visibility against video
          ctx.fillStyle = i % 2 === 0 ? '#22c55e' : '#16a34a'; 
          ctx.strokeStyle = '#14532d'; // Dark outline
          ctx.lineWidth = 1;
          
          ctx.arc(segment.x, segment.y, BODY_RADIUS, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    requestRef.current = requestAnimationFrame(gameLoop);
  };

  // Initialize MediaPipe and Camera
  useEffect(() => {
    let isMounted = true;
    let stream: MediaStream | null = null;

    const initVision = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0/wasm"
        );
        
        if (!isMounted) return;

        handLandmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          numHands: 1
        });

        if (isMounted) {
          startCamera();
        }
      } catch (error) {
        console.error("Error initializing vision:", error);
        if (isMounted) setGameState(GameState.PERMISSION_DENIED);
      }
    };

    const startCamera = async () => {
      if (!videoRef.current) return;
      
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: "user"
          }
        });
        
        if (!isMounted) {
          stream?.getTracks().forEach(track => track.stop());
          return;
        }

        videoRef.current.srcObject = stream;
        videoRef.current.addEventListener("loadeddata", () => {
          if (!isMounted) return;
          resetGame();
          setGameState(GameState.PLAYING);
          
          // Start the loop here, ensuring we don't duplicate
          if (requestRef.current) cancelAnimationFrame(requestRef.current);
          requestRef.current = requestAnimationFrame(gameLoop);
        });
      } catch (err) {
        console.error("Camera denied:", err);
        if (isMounted) setGameState(GameState.PERMISSION_DENIED);
      }
    };

    initVision();

    return () => {
      isMounted = false;
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
      if (videoRef.current && videoRef.current.srcObject) {
        const tracks = (videoRef.current.srcObject as MediaStream).getTracks();
        tracks.forEach(track => track.stop());
      }
      if (handLandmarkerRef.current) {
        handLandmarkerRef.current.close();
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full bg-slate-900 flex items-center justify-center overflow-hidden">
      {/* Hidden video element for processing */}
      <video
        ref={videoRef}
        className="absolute top-0 left-0 w-full h-full object-cover opacity-0 pointer-events-none -z-10"
        playsInline
        autoPlay
        muted
      />

      {/* Main Canvas */}
      <canvas
        ref={canvasRef}
        width={CANVAS_WIDTH}
        height={CANVAS_HEIGHT}
        className="w-full h-full object-contain"
        style={{ maxWidth: '100%', maxHeight: '100%' }}
      />

      {/* Score UI */}
      <div className="absolute top-6 left-6 z-10">
        <div className="bg-black/40 backdrop-blur-md px-6 py-3 rounded-full border border-white/10 shadow-lg flex items-center gap-3">
          <div className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />
          <span className="text-white font-mono font-bold text-2xl tracking-widest">
            {score.toString().padStart(4, '0')}
          </span>
        </div>
      </div>

      {/* Game State Overlay */}
      {gameState !== GameState.PLAYING && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          {gameState === GameState.LOADING && (
            <div className="text-white text-center">
              <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"/>
              <p className="text-xl font-medium tracking-wide">Initializing Vision...</p>
            </div>
          )}
          {gameState === GameState.PERMISSION_DENIED && (
             <div className="text-red-400 text-center bg-red-950/50 p-8 rounded-2xl border border-red-500/30">
               <p className="text-2xl font-bold mb-2">Camera Access Required</p>
               <p>Please enable camera access to play.</p>
             </div>
          )}
        </div>
      )}
    </div>
  );
};