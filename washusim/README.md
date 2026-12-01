# WashU Simulator

Walk or bike through Washington University’s Danforth Campus. Start at Brookings Hall, Graham Chapel, Olin Library, Lopata Hall or the Skinker MetroLink station. From Skinker, follow the diagonal path through Green Hall’s stone arch. Inside the vault, a doorway opens on each side. Continue through to the garden and follow the path to McKelvey. As you face its glass façade, the entrance is on the right under the canopy.

From Tisch Park, look for the **Jubel** inscription below the glass lobby. Search for **Jubel** on the map to visit its park, west, north and east entrances individually. Each opens into a short vestibule as far as the inner doors. At Lopata, enter through the east doors, turn left near that end of the gallery, and take the south stairs to the terrace. The walkway west under the connector leads toward Olin Library. Follow the path along the east side and around the corner to the recessed south doors.

The November 29, 2026 map covers 1.57 by 1.275 kilometers, including Danforth, the South 40 and the western athletics grounds. Its 249 building footprints include all 88 Danforth and 28 South 40 records in WashU’s campus zones inventory, plus buildings in the adjoining streets. The university’s public basemap, surveyed walks, entrances and tree inventory supplement OpenStreetMap. St. Louis time and weather update during play.

At Olin Library, the south walk leads past a low brick bicycle court to the covered porch. Follow the ramp through the outer doors to the book display inside the vestibule. From farther back, look above the inscribed stone sun screen for the octagonal glass reading room.

The ground follows a two-meter elevation grid with local corrections around walkways, stairs and the Lopata gallery. The 2017 St. Louis lidar survey supplies fitted roof planes for 174 buildings, continuous triangulated roofs for 59 buildings and two additional measured roofs. For 45 footprints, including the Danforth University Center, Mallinckrodt and the South 40 residence halls, the model distinguishes pitched surfaces, flat decks and taller rooftop structures using the survey and aerial imagery. Street and aerial photographs guide the roof shapes at Green, McKelvey and Jubel and the placement of the studio rooflights at Givens. The East and Central underground garages each have one explorable level inside their mapped footprint. Their interiors, the café furnishings, supplemental lamp positions and temporary Mudd Field fence are reconstructions.

At Mallinckrodt, the curved Edison Theatre wall faces the south walk. Bowles Plaza has tiered seating between its four stair aisles. The Orange Street bus shelter has a route board, a raised waiting pad and a parked #1 Gold MetroBus. Open the map with **M** and search for **Edison Theatre**, **Bowles Plaza** or **bus station**.

The South 40 Clocktower stands in the plaza on the north side of Shepley Drive between Gregg, Lien and Zetcher houses. Its four faces show St. Louis time. The stairs beside the curved storefront lead to the outdoor dining terrace. To visit the plaza, open the map with **M**, search for **Clocktower** and press **Enter**.

The Swamp and its surrounding walks use the lawn openings in WashU’s sidewalk survey. The recreation grounds include the eight-lane Bushyhead Track, the Francis Field grandstand, two turf diamonds, the Tao tennis courts and the South 40 sand and basketball courts. Open-sided shelters, bicycles parked at mapped racks, area directories, MetroBus stop signs and Little Free Libraries line the walks. The bicycles and café seating are illustrative. Spring flowering colors follow species recorded in the university tree inventory.

## Run locally

From this folder, start a static web server with Python 3.

```sh
python3 tools/serve.py
```

Open [the simulator](http://127.0.0.1:4173/) in a browser with WebGL enabled. The terrain, map, photographs, and rendering library are included. The weather feed uses the browser’s internet connection and requires no API key.

## Explore

Enter a username on the title screen or use the suggested guest name. Players who press **Play** on the same site join a shared campus and can see each other’s students and nameplates. The HUD counts connected players including you. Returning to the title screen leaves the campus.

Remote students move between network updates using their last reported speed and turn. Browsers exchange signed presence updates so a stationary player stays visible while a connection recovers. Each browser reports which players it can hear directly so the other players can switch to the relay if a WebRTC connection stalls in one direction. Leaving removes the avatar, and an abrupt disconnect expires after about 12 seconds without a position or presence update.

Press **Enter** or tap **Chat** to talk to players within 25 meters on the same campus or garage level. **Enter** sends and **Esc** returns to walking. Chat uses the existing peer connection or encrypts the message for each nearby recipient on the relay. The last 32 messages stay in the current session and clear when you leave.

The static site uses Trystero and public Nostr relays for introductions. Browsers prefer WebRTC data channels. If a direct connection takes too long or fails, each browser encrypts its player updates for the other players and sends them through the relays as ephemeral messages. Movement updates arrive less frequently over this fallback. The campus is configured for at most 32 players, including you. It runs without a dedicated game server or database.

One tab per browser profile can run the 3D campus. Additional tabs stay on the title photograph. To switch tabs, close the first tab or return to its menu, then press **Play** in the other tab. Browsers that cannot reserve a tab can play solo. Private browsing and separate browser profiles have independent reservations. To test multiplayer, open the same simulator URL on two computers, choose Brookings Hall and press **Play** on each.

- Press **Play** to start at the location shown. Use the arrows beside the location name to change the starting point.
- Press **P** to choose a student, or use the **Choose student** button. Your student choice is saved in this browser. Each session starts in third person. Drag to orbit and press **T** to switch between first and third person. Press **H** to see the controls.
- Use **W/S** to walk forward and back and **A/D** to turn. The arrow keys also support walking and turning. The camera follows your heading in either perspective. Hold **Shift** to run or pedal faster. Press **C** to crouch or stand while on foot and **Space** to jump. Double-click the scene to capture the mouse and press **Esc** to release it.
- Press **B** to switch between walking and cycling. The circular minimap follows the camera. Press **M** or click the minimap for the campus directory. Search for places such as **The Swamp** or **Kelly Baseball Field** and select **Travel here**. Use the wheel or the **+** and **−** buttons to zoom, then drag to pan. The expanded map opens with geographic north at the top. Click the compass to rotate it 90° clockwise.
- Press **E** or tap the prompt by a garage entrance to go underground or return to campus. The minimap switches to that garage’s floor plan. Visit the Parkside Café terrace, Tisch Park benches, South 40 courts or the western athletic fields from nearby campus paths.
- On a touchscreen, steer and move with the left stick. Drag the scene to look around or tap **Jump** to hop.
- Sound is optional. Toggle it from the title screen or the Controls menu.

## Local conditions

The clock reads UTC from the web server and displays Central Time with daylight saving time for `America/Chicago`. It keeps ticking between updates and uses the device clock if the server time is unavailable at startup. The sun direction and elevation are calculated from the current instant and the campus coordinates. Twilight brings up the path lamps, lit windows and landmark floodlights.

The browser checks the National Weather Service every ten minutes for St. Louis Lambert observations (KSTL) and tries St. Louis Downtown Airport (KCPS) if the Lambert report is missing or old. Cloud cover, visibility, precipitation and wind affect the scene. Station conditions can differ from the weather at the university. During an outage, an observation older than two hours is labeled with its time. After six hours it expires, the weather readout shows its availability, and the solar clock keeps running. [National Weather Service observations](https://api.weather.gov/stations/KSTL/observations/latest)

See [asset credits](CREDITS.md) for the map, terrain, photographs, textures and licenses.
