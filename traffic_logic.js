// Ensure ALL JavaScript is executed after the DOM is fully loaded.
document.addEventListener('DOMContentLoaded', (event) => {
    const IntersectionSize = 150;
    const RoadWidth = 150;
    const CanvasSize = 600;
    const CarSpeed = 2; // Pixels per frame
    const CarSize = 10;
    const MAX_CAPACITY = 3; 
    const AMBULANCE_SPEED = 3;

    // Synchronization Timings (Matching C code)
    const NS_GREEN_TIME = 7000;
    const EW_GREEN_TIME = 7000;
    const YELLOW_TIME = 2000;
    const ALL_RED_TIME = 1000;
    const SPAWN_INTERVAL = 500; 

    // --- GLOBAL STATE ---
    let currentPhase = 0; // 0: NS_GREEN, 1: NS_YELLOW, 2: EW_GREEN, 3: EW_YELLOW, 4: ALL_RED
    let intersectionOccupancy = 0;
    let cars = [];
    let carIdCounter = 1;
    let animationFrameId = null;
    let isRunning = false;
    let spawnTimer = null;
    let isEmergencyActive = false;
    let emergencyVehicle = null;

    const log = (message, color = 'text-gray-700') => {
        const logBox = document.getElementById('log-box');
        const entry = document.createElement('div');
        entry.className = `log-entry ${color}`;
        const time = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecond: '3-digit' });
        entry.innerHTML = `[${time.slice(0, 8)}.${String(performance.now()).split('.')[0].slice(-3)}] ${message}`;
        logBox.prepend(entry);
        if (logBox.children.length > 50) {
            logBox.removeChild(logBox.lastChild);
        }
    };

    const updateStatusDisplays = () => {
        const phaseMap = ['NS_GREEN', 'NS_YELLOW', 'EW_GREEN', 'EW_YELLOW', 'ALL_RED'];
        document.getElementById('current-phase').textContent = `Phase: ${phaseMap[currentPhase]}`;
        document.getElementById('capacity-status').textContent = `Capacity: ${intersectionOccupancy}/${MAX_CAPACITY}`;
        document.getElementById('emergency-status').classList.toggle('hidden', !isEmergencyActive);
    };

    // --- Traffic Light Controller (Thread Proxy) ---
    const trafficLightController = async () => {
        while (isRunning) {
            // Preemption Check (Mutex Proxy - checked on every cycle start)
            if (isEmergencyActive) {
                currentPhase = 4; // ALL_RED
                updateLights('ALL_RED');
                await sleep(100); // Poll more frequently while emergency is active
                continue; // Loop back and check the flag again
            }
            
            // 1. NS GREEN PHASE
            currentPhase = 0;
            updateLights('NS_GREEN');
            log(`--- SIGNAL: NORTH-SOUTH GREEN (${NS_GREEN_TIME/1000} s) ---`, 'text-green-600 font-bold');
            updateStatusDisplays();
            await sleep(NS_GREEN_TIME);
            if (!isRunning) return;

            // 2. NS YELLOW PHASE
            currentPhase = 1;
            updateLights('NS_YELLOW');
            log(`--- SIGNAL: NORTH-SOUTH YELLOW (${YELLOW_TIME/1000} s) ---`, 'text-yellow-600 font-bold');
            updateStatusDisplays();
            await sleep(YELLOW_TIME);
            if (!isRunning) return;
            await sleep(ALL_RED_TIME); // Simulate ALL RED clearance time
            if (!isRunning) return;

            // 3. EW GREEN PHASE
            currentPhase = 2;
            updateLights('EW_GREEN');
            log(`--- SIGNAL: EAST-WEST GREEN (${EW_GREEN_TIME/1000} s) ---`, 'text-green-600 font-bold');
            updateStatusDisplays();
            await sleep(EW_GREEN_TIME);
            if (!isRunning) return;

            // 4. EW YELLOW PHASE
            currentPhase = 3;
            updateLights('EW_YELLOW');
            log(`--- SIGNAL: EAST-WEST YELLOW (${YELLOW_TIME/1000} s) ---`, 'text-yellow-600 font-bold');
            updateStatusDisplays();
            await sleep(YELLOW_TIME);
            if (!isRunning) return;
            await sleep(ALL_RED_TIME); // Simulate ALL RED clearance time
            if (!isRunning) return;
        }
    };

    // --- Light Update Helper ---
    const updateLights = (state) => {
        const tlElements = document.querySelectorAll('.traffic-light');
        tlElements.forEach(el => el.classList.remove('all-red'));

        const lights = {
            'tl-north': ['red', 'red'], 'tl-south': ['red', 'red'],
            'tl-east': ['red', 'red'], 'tl-west': ['red', 'red']
        };
        
        switch (state) {
            case 'NS_GREEN':
                lights['tl-north'] = ['red', 'green']; 
                lights['tl-south'] = ['red', 'green']; 
                break;
            case 'NS_YELLOW':
                lights['tl-north'] = ['red', 'yellow']; 
                lights['tl-south'] = ['red', 'yellow']; 
                break;
            case 'EW_GREEN':
                lights['tl-east'] = ['green', 'red']; 
                lights['tl-west'] = ['green', 'red']; 
                break;
            case 'EW_YELLOW':
                lights['tl-east'] = ['yellow', 'red']; 
                lights['tl-west'] = ['yellow', 'red']; 
                break;
            case 'ALL_RED':
                tlElements.forEach(el => el.classList.add('all-red'));
                break;
        }

        for (const id in lights) {
            const bulbElements = document.getElementById(id).children;
            // Red index 0, Yellow index 1, Green index 2
            const [light1, light2] = lights[id];
            
            Array.from(bulbElements).forEach(el => {
                el.classList.remove('on-red', 'on-yellow', 'on-green');
            });

            if (state === 'ALL_RED' || light1 === 'red' || light2 === 'red') bulbElements[0].classList.add('on-red');
            if (light1 === 'yellow' || light2 === 'yellow') bulbElements[1].classList.add('on-yellow');
            if (light1 === 'green' || light2 === 'green') bulbElements[2].classList.add('on-green');
        }
    };

    // --- Emergency Vehicle Thread (High Priority) ---
    const emergencyController = async () => {
        // Delay to allow normal traffic flow to establish
        await sleep(15000); 
        if (!isRunning) return;

        // Spawn Ambulance (always from West for visual consistency)
        emergencyVehicle = new Car(99, 'west', true);
        log("EMERGENCY: Dispatch initiated. Vehicle approaching intersection.", 'text-red-700 font-bold');

        // 1. Preemption (Mutex Proxy): Set flag and force ALL_RED
        isEmergencyActive = true;
        log("EMERGENCY: **PREEMPTION SUCCESSFUL**. Traffic controller forced to ALL RED.", 'text-red-700 font-bold');

        // 2. Resource Clearance (Semaphore Proxy): Wait for capacity to empty
        // This loop acts as the C code's sem_wait() loop that acquires all 3 tokens
        while (intersectionOccupancy > 0) {
            log(`EMERGENCY: Waiting for intersection to clear... (${intersectionOccupancy} cars remaining)`, 'text-red-500');
            await sleep(500);
        }
        
        log("EMERGENCY: Intersection is clear. PROCEEDING with override.", 'text-red-700 font-bold');
        emergencyVehicle.isCrossing = true; // Force crossing
        
        // 3. Cleanup: Once ambulance is past the stop line, we assume it's committed to crossing
        // Use the Car's own method to check if it has fully exited.
        while (emergencyVehicle && !emergencyVehicle._isExitingIntersection()) { 
            await sleep(50); 
        }
        
        // Remove emergency vehicle
        if (emergencyVehicle) {
            emergencyVehicle.element.remove();
        }
        emergencyVehicle = null;

        // 4. Resume Normal Flow
        isEmergencyActive = false;
        log("EMERGENCY VEHICLE EXITED. Resuming normal traffic cycle.", 'text-green-700 font-bold');
    };


    // --- Vehicle Thread (Car Class) ---
    class Car {
        constructor(id, approach, isEmergency = false) {
            this.id = id;
            this.approach = approach; 
            this.isCrossing = false;
            this.isEmergency = isEmergency;
            this.element = document.createElement('div');
            this.element.className = this.isEmergency ? 'ambulance' : 'car';
            if (!this.isEmergency) {
                this.element.style.backgroundColor = `#${Math.floor(Math.random()*16777215).toString(16)}`;
            } else {
                this.element.innerHTML = '⚡️';
            }

            // Initial position setup (using only one lane per direction for simplicity)
            const laneOffset = this.isEmergency ? 10 : (this.approach === 'north' || this.approach === 'east' ? 20 : -35);

            switch (approach) {
                case 'north': 
                    this.x = CanvasSize / 2 + laneOffset; 
                    this.y = -CarSize; 
                    this.stopLineY = CanvasSize / 2 - IntersectionSize / 2 + 5;
                    break;
                case 'south': 
                    this.x = CanvasSize / 2 + laneOffset; 
                    this.y = CanvasSize + CarSize; 
                    this.stopLineY = CanvasSize / 2 + IntersectionSize / 2 - 5 - CarSize;
                    break;
                case 'east': 
                    this.x = CanvasSize + CarSize; 
                    this.y = CanvasSize / 2 + laneOffset; 
                    this.stopLineX = CanvasSize / 2 + IntersectionSize / 2 - 5 - CarSize;
                    break;
                case 'west': 
                    this.x = -CarSize; 
                    this.y = CanvasSize / 2 + laneOffset; 
                    this.stopLineX = CanvasSize / 2 - IntersectionSize / 2 + 5;
                    break;
            }
            
            this.element.style.left = `${this.x}px`;
            this.element.style.top = `${this.y}px`;
            document.getElementById('car-container').appendChild(this.element);
            
            if (!this.isEmergency) log(`Vehicle ${this.id} (${approach}) approaching intersection.`);
        }

        // Maps approach to the required Green Phase (Conditional Wait check)
        _isLightGreen() {
            if (isEmergencyActive) return false; // Always red when emergency is active

            if (this.approach === 'north' || this.approach === 'south') {
                return currentPhase === 0; // NS_GREEN
            } else {
                return currentPhase === 2; // EW_GREEN
            }
        }

        // Checks if car is past the stop line barrier (entering the intersection)
        _isEnteringIntersection() {
            switch (this.approach) {
                case 'north': return this.y >= this.stopLineY;
                case 'south': return this.y <= this.stopLineY;
                case 'east': return this.x <= this.stopLineX;
                case 'west': return this.x >= this.stopLineX;
            }
            return false;
        }

        // Checks if the car has finished crossing the critical section
        _isExitingIntersection() {
            const center = CanvasSize / 2;
            const exitLine = IntersectionSize / 2 + CarSize; 

            switch (this.approach) {
                case 'north': return this.y > center + exitLine;
                case 'south': return this.y < center - exitLine;
                case 'east': return this.x < center - exitLine;
                case 'west': return this.x > center + exitLine;
            }
            return false;
        }

        // Main Car Thread Loop (Update Function)
        animate() {
            const isGreen = this._isLightGreen();
            const shouldStopAtLine = !this.isCrossing && this._isEnteringIntersection() && !isGreen;
            const intersectionFull = intersectionOccupancy >= MAX_CAPACITY;

            if (this.isCrossing) {
                // Car is past the stop line and moving. Check if it's exiting.
                this._move();
                if (this._isExitingIntersection()) {
                    this.isCrossing = false; 
                    if (!this.isEmergency) {
                        // Normal Car cleanup
                        intersectionOccupancy--; // SEMAPHORE POST (Release capacity)
                        log(`Vehicle ${this.id} (${this.approach}) EXITING intersection. Capacity: ${intersectionOccupancy}/${MAX_CAPACITY}`, 'text-blue-500');
                        this.element.remove();
                        return true; // Mark for removal from 'cars' array
                    } else {
                        // Emergency Car: Controlled by emergencyController. Do NOT return true or remove element here.
                        return false; 
                    }
                }
            } else if (shouldStopAtLine) {
                // Stop Line Barrier (CONDITIONAL WAIT proxy)
                if (!this.isEmergency && !this.isWaitingLogged) {
                    log(`Vehicle ${this.id} (${this.approach}) WAITING for Green Light (or Emergency clearance).`, 'text-red-500');
                    this.isWaitingLogged = true;
                }
            } else if (this._isEnteringIntersection() && isGreen && !intersectionFull) {
                // Light is Green AND Intersection is not full (SEMAPHORE WAIT proxy succeeded)
                intersectionOccupancy++; // SEMAPHORE WAIT (Acquire capacity)
                this.isCrossing = true;
                log(`Vehicle ${this.id} (${this.approach}) ENTERING intersection. Capacity: ${intersectionOccupancy}/${MAX_CAPACITY}`, 'text-green-500');
                this._move();
            } else if (this._isEnteringIntersection() && isGreen && intersectionFull) {
                // Light is Green BUT Intersection is full (Semaphore is blocking)
                if (!this.isWaitingLogged) {
                    log(`Vehicle ${this.id} (${this.approach}) BLOCKED by Intersection Capacity.`, 'text-yellow-600');
                    this.isWaitingLogged = true;
                }
            } else {
                // Car is approaching the stop line
                this._move();
            }

            this.element.style.left = `${this.x}px`;
            this.element.style.top = `${this.y}px`;
            return false; // Not marked for removal
        }

        _move() {
            const speed = this.isEmergency ? AMBULANCE_SPEED : CarSpeed;
            switch (this.approach) {
                case 'north': this.y += speed; break;
                case 'south': this.y -= speed; break;
                case 'east': this.x -= speed; break;
                case 'west': this.x += speed; break;
            }
        }
    }

    // --- Main Animation Loop ---
    const animateLoop = () => {
        if (!isRunning) return;

        // Update car positions and check for removal
        cars = cars.filter(car => !car.animate());
        
        // Move the emergency vehicle separately if active
        if (emergencyVehicle) {
            emergencyVehicle.animate(); 
        }
        
        updateStatusDisplays();
        animationFrameId = requestAnimationFrame(animateLoop);
    };

    // --- Car Spawning ---
    const spawnCar = () => {
        if (!isRunning) return;
        if (isEmergencyActive) {
            spawnTimer = setTimeout(spawnCar, SPAWN_INTERVAL + Math.random() * 1000); // Check again later
            return;
        }
        
        const approaches = ['north', 'south', 'east', 'west'];
        const randomApproach = approaches[Math.floor(Math.random() * approaches.length)];

        if (carIdCounter <= 30) { // Increased car count to better demonstrate synchronization
            cars.push(new Car(carIdCounter++, randomApproach));
        } else if (cars.length === 0 && !emergencyVehicle) {
            stopSimulation();
            log("All scheduled vehicles have crossed. Simulation finished.", 'text-gray-900 font-bold');
            return;
        }
        spawnTimer = setTimeout(spawnCar, SPAWN_INTERVAL + Math.random() * 1000); 
    };


    // --- Control Functions ---
    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    const startSimulation = () => {
        if (isRunning) return;
        isRunning = true;
        document.getElementById('start-btn').textContent = 'Running...';
        document.getElementById('start-btn').disabled = true;

        // Reset state
        document.getElementById('car-container').innerHTML = '';
        cars = [];
        carIdCounter = 1;
        intersectionOccupancy = 0;
        document.getElementById('log-box').innerHTML = '';
        emergencyVehicle = null;
        isEmergencyActive = false;
        
        log("Simulation Started. Dynamic Priority System Online.", 'text-green-700');
        trafficLightController();
        animateLoop();
        spawnCar();
        emergencyController(); // Start high-priority thread
    };

    const stopSimulation = () => {
        isRunning = false;
        document.getElementById('start-btn').textContent = 'Start Simulation';
        document.getElementById('start-btn').disabled = false;
        cancelAnimationFrame(animationFrameId);
        clearTimeout(spawnTimer);
        updateLights('OFF');
    };

    // Expose startSimulation globally so it can be called by the button's onclick attribute
    window.startSimulation = startSimulation;

    // Initial view setup
    updateLights('OFF');
    updateStatusDisplays();
});
