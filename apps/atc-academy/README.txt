ATC ACADEMY — Voice Controller Trainer (Chrome extension)

INSTALL
1. Unzip this folder somewhere permanent (e.g. Documents/atc-academy).
2. In Chrome go to  chrome://extensions
3. Turn on "Developer mode" (top right).
4. Click "Load unpacked" and pick the atc-academy folder.
5. Pin the radar icon in the toolbar and click it. The trainer opens in its own tab.

PLAY
- Choose an airport (KLAX, KSFO, KJFK) and a position (Clearance, Ground, Tower, Approach, or mixed).
- Allow the microphone when Chrome asks.
- A pilot calls you. Hold the big button (or the Space bar), speak your instruction, and let go.
- Correct: the pilot reads it back and you score points. Missing or wrong: "Say again..."
- The flight strip has the facts you need (runway, wind, squawk, frequencies). The task box says what to do.
- Stuck? The hint shows example phraseology (costs 30 points). After 3 misses it appears automatically.
- Watch for traps: tell a departing jet "cleared to land" and the pilot will call you on it.

TRAFFIC MAP
- The map above the radio shows the airport's runways (amber labels = arrival runways, blue = departure runways)
  with dashed approach paths, and traffic landing and departing in green.
- The aircraft you're talking to has a white box around it. Its tag shows callsign, then the runway
  (down-arrow = landing, up-arrow = departing), altitude in hundreds of feet ("025" = 2,500 ft, GND = on the ground),
  and its squawk code. 7700 = emergency, 7500 = hijack.
- It moves as you give instructions: cleared for takeoff -> it rolls and climbs out; cleared to land -> it lands; go around -> it climbs away.
- Nothing lands by itself. Arrivals wait in holding patterns (tag shows HOLD) until it's their turn with you.
  An aircraft on final with no landing clearance circles short of the runway until you clear it to land - or say
  "<callsign>, go around" and it goes around.

PAUSE (single player)
- Press Pause in the top bar. The AI controller works your traffic while you watch - a good way to learn the
  phraseology. No points while paused. Press Resume to take over again.

CHAT WITH THE AI PILOTS (single player)
- Switch the message box from Radio to Chat (it switches automatically when you Pause). Pick a pilot in
  "Chatting with" - the plane you're working now, or one of the last few - and just talk.
- Every pilot has their own name, personality, route and passengers, and knows what they're doing right now.
- Smart AI pilots use Chrome's free built-in AI (Gemini Nano). It runs on your own computer - no account or
  key. It needs desktop Chrome 138 or newer on Windows, Mac, Linux or a Chromebook Plus, and about 22 GB of
  free disk space. If the model isn't downloaded yet, click "Turn on smart AI pilots" (one-time download).
- On computers that can't run it, pilots still chat using a simpler built-in conversation engine.

TRAINEE MODE
- On by default while you're a Trainee (toggle it on the start screen or with the button under your task).
- A blue "Say this" box shows exactly what to say to the plane you're working - just read it out.
- Emergencies flash red with MAYDAY / PAN-PAN / SECURITY / 7500 on the tag, and their landing runway lights up.

📢 ALL STATIONS (major announcements)
- Click "📢 All Stations" next to your score. This scenario only ever happens when you click it.
- Make an announcement to every aircraft, starting with "Attention all aircraft": a runway closure, a
  thunderstorm ground stop, a new ATIS with a runway change, or an airport closure for Air Force One.
- Every aircraft on frequency acknowledges in its own voice, then one pilot asks a follow-up you must answer.
- Multiplayer: ATC clicks "📢 All Stations" and the next transmission goes out as an announcement - every
  pilot gets a big banner.

AIRLINES & PRESIDENTIAL FLIGHTS
- 50 airlines from around the world - British Airways, Lufthansa, Qatar, Turkish, Emirates, Air France, KLM,
  Japan Airlines, Singapore, Qantas, Air Canada and more, plus all the major US airlines and cargo carriers.
  Call them by their name and number, e.g. "British Airways 286, runway 25R, cleared for takeoff."
  International flights fly to and from their home city (London, Doha, Istanbul...).
- Presidential: Air Force One and Air Force Two (no flight number - the name is the callsign). They show up
  rarely in normal shifts, or any time with the "Air Force One" drill button. Shown in gold.
- In multiplayer, pilots can pick any airline, Air Force One / Two, or a private plane.

MAYDAY vs PAN-PAN
- MAYDAY = life-threatening emergency (engine failure or fire, smoke, decompression). Squawk 7700. Shown in RED. Top priority.
- PAN-PAN = urgent but NOT life-threatening (unwell but stable passenger, minor bird strike, a failed system
  with a working backup). Squawk stays the same. Shown in AMBER. Priority handling.

EMERGENCY DRILLS
- Use the Emergency drills buttons (left side) to trigger one as your very next aircraft:
  MAYDAY (engine failure, fire, smoke, decompression), PAN-PAN (medical, bird strike, hydraulics),
  and security THREAT LEVELS 1-4 (disruptive -> physically abusive -> life-threatening -> flight deck breach / squawk 7500).
- Pick "Emergencies & security only" as your position for a whole shift of them.
- In mixed shifts, about 1 aircraft in 7 has an emergency without warning.

PILOT VOICES
- Pick a voice on the start screen (gear icon to get back there) and press "Test". Voices marked with a star are the
  most natural ones on your computer. "Auto" picks from the best few so each pilot sounds different.
- For the most human voices:
  Mac: System Settings > Accessibility > Spoken Content > System Voice > Manage Voices, download an English
       "Premium" or "Enhanced" voice (e.g. Ava, Zoe, Evan), then restart Chrome.
  Windows/ChromeOS/Mac: the "Google US English" / "Google UK English" voices are usually good (need internet).

MULTIPLAYER (online)
- Click "Multiplayer" (top bar, or the link on the start screen).
- One person picks Air Traffic Control and clicks "Create room". They get a 5-letter room code - send it to friends.
- Everyone else picks Pilot, enters the code, a callsign (e.g. Southwest 1234 or Cessna 345CP), an aircraft,
  and departure or arrival, then clicks "Join room". Up to 8 pilots per room.
- Hold the transmit button (or Space) to talk - everyone in the room hears your real voice over the radio.
  Typed messages work too and are read aloud to the others.
- ATC: say clearances with the pilot's callsign ("Southwest 1234, runway 25R, cleared for takeoff").
  They're recognized automatically; the buttons on each flight strip are a backup.
- Pilots: your Taxi / Take off / Land buttons unlock only once ATC clears you. Read back, then press the button.
  You can declare MAYDAY, PAN-PAN or squawk 7500 at any time - it flashes red for everyone.
- Connection: players connect directly to each other (WebRTC). A free public PeerJS server introduces you using
  the room code. If it's ever down, or your network blocks it, you can run your own PeerServer and enter it under
  "Advanced: connection server" (everyone in the room must use the same setting).
- Each player needs Chrome with this extension installed.
- ATC break: press "Take a break". An AI controller takes the frequency and clears everyone (taxi, takeoff,
  approach, landing, emergencies first). Chat with your pilots in the Chat tab next to Radio - you can still
  key the radio any time. Press "Back to work" to take over again.
- Chat (anyone, any time): switch the message box from Radio to Chat for off-frequency small talk.

NOTES
- Voice recognition uses Chrome's built-in speech service and needs an internet connection.
- You can always type a transmission instead of speaking it.
- Your score, streak, accuracy and rank are saved between sessions. To start over, click the ↺ button next to
  your score, then click it again to confirm.
