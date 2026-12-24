// Settings you might want to change. Everything the drawings depend on is here at the top.

// Spacing between neighbouring tungsten atoms in each crystal, in nanometres.
// WS2 is slightly smaller than WSe2, and that mismatch gives a moiré pattern even at zero twist.
const ws2SpacingNm = 0.315;
const wse2SpacingNm = 0.328;

// How far apart the WSe2 dots are on screen, in pixels, and how big each dot is compared to that.
// Small screens use a tighter spacing, otherwise too few atoms fit for the moiré pattern to show.
const largestSpacingPixels = 10;
const smallestSpacingPixels = 5.5;
const atomsPerFlakeRadius = 34;
const dotRadiusFraction = 0.31;

// The page opens with the layers far apart in angle and settles to the resting angle
const startingTwistDegrees = 8;
const restingTwistDegrees = 3;
const openingMotionMilliseconds = 2600;

const bottomAtomColour = "#12999e";
const topAtomColour = "#262829";
const bottomFlakeTint = "rgba(18, 153, 158, 0.10)";
const topFlakeTint = "rgba(38, 40, 41, 0.05)";

// The outline of each flake, as corner points around its own centre.
// A value of 1 means one flake radius. The edges follow crystal directions, like real exfoliated flakes.
const bottomFlakeOutline = [
  [-0.98, 0.14],
  [-0.52, -0.66],
  [0.24, -0.66],
  [0.44, -1.0],
  [1.02, 0.0],
  [0.66, 0.62],
  [-0.70, 0.62],
];
const topFlakeOutline = [
  [-0.62, -0.30],
  [-0.28, -0.88],
  [0.58, -0.88],
  [1.0, -0.16],
  [0.42, 0.84],
  [-0.12, 0.84],
  [-0.36, 0.42],
  [-0.20, 0.14],
];


// Find the parts of the page that the drawing code talks to
const latticeCanvas = document.getElementById("lattice-canvas");
const twistSlider = document.getElementById("twist-slider");
const twistReading = document.getElementById("twist-reading");
const periodReading = document.getElementById("period-reading");
const visitorPrefersNoMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// These hold the finished picture of each flake. Drawing thousands of dots is slow,
// so each flake is drawn once and then only the finished picture is rotated.
let bottomFlakePicture = null;
let topFlakePicture = null;
let flakeRadiusPixels = 0;
let openingMotionIsRunning = false;


// Work out the distance between bright spots of the moiré pattern for a given twist.
// This is the standard formula for two triangular lattices with a size mismatch and a twist.
function calculateMoirePeriodNm(twistDegrees) {
  const twistRadians = twistDegrees * Math.PI / 180;
  const mismatch = (wse2SpacingNm - ws2SpacingNm) / ws2SpacingNm;
  const twistPart = 2 * (1 + mismatch) * (1 - Math.cos(twistRadians));
  const mismatchPart = mismatch * mismatch;
  return wse2SpacingNm / Math.sqrt(twistPart + mismatchPart);
}


// Trace the outline of a flake so it can be filled or used as a cutting edge
function traceFlakeOutline(drawing, outline, radius) {
  drawing.beginPath();
  for (const [cornerX, cornerY] of outline) {
    drawing.lineTo(cornerX * radius, cornerY * radius);
  }
  drawing.closePath();
}


// Draw one flake, with all of its atoms, onto its own hidden canvas
function drawFlakePicture(outline, radius, atomSpacing, atomColour, tintColour, pixelRatio) {
  const picture = document.createElement("canvas");
  const pictureSize = Math.ceil(radius * 2.4);
  picture.width = pictureSize * pixelRatio;
  picture.height = pictureSize * pixelRatio;

  // Put the zero point in the middle so that the flake later rotates around its own centre
  const drawing = picture.getContext("2d");
  drawing.scale(pixelRatio, pixelRatio);
  drawing.translate(pictureSize / 2, pictureSize / 2);

  // Fill the flake with a light tint, then use the same outline to cut off atoms outside it
  traceFlakeOutline(drawing, outline, radius);
  drawing.fillStyle = tintColour;
  drawing.fill();
  drawing.clip();

  // The metal atoms sit on a triangular lattice: rows closer together than the atoms
  // within a row, with every second row shifted by half a spacing
  const rowSpacing = atomSpacing * Math.sqrt(3) / 2;
  const rowsEachSide = Math.ceil(pictureSize / 2 / rowSpacing);
  const atomsEachSide = Math.ceil(pictureSize / 2 / atomSpacing) + 1;
  const dotRadius = atomSpacing * dotRadiusFraction;

  drawing.beginPath();
  for (let row = -rowsEachSide; row <= rowsEachSide; row++) {
    const rowShift = (Math.abs(row) % 2) * atomSpacing / 2;
    for (let atom = -atomsEachSide; atom <= atomsEachSide; atom++) {
      const atomX = atom * atomSpacing + rowShift;
      const atomY = row * rowSpacing;
      drawing.moveTo(atomX + dotRadius, atomY);
      drawing.arc(atomX, atomY, dotRadius, 0, Math.PI * 2);
    }
  }
  drawing.fillStyle = atomColour;
  drawing.fill();

  return picture;
}


// Put one finished flake picture on the page at the right place and angle
function placeFlake(drawing, picture, centreX, centreY, angleDegrees, pixelRatio) {
  const shownSize = picture.width / pixelRatio;
  drawing.save();
  drawing.translate(centreX, centreY);
  drawing.rotate(angleDegrees * Math.PI / 180);
  drawing.drawImage(picture, -shownSize / 2, -shownSize / 2, shownSize, shownSize);
  drawing.restore();
}


// Draw both flakes at the current twist and update the two numbers beside the slider
function showTwist(twistDegrees) {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const width = latticeCanvas.clientWidth;
  const height = latticeCanvas.clientHeight;
  const drawing = latticeCanvas.getContext("2d");
  drawing.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  drawing.clearRect(0, 0, width, height);

  // The bottom flake stays still. The top flake sits a little up and to the right, so that
  // part of each flake is left uncovered and the visitor can see a plain lattice too.
  // The small shifts put the pair of flakes in the middle of the drawing area.
  const centreX = width / 2 - flakeRadiusPixels * 0.05;
  const centreY = height / 2 + flakeRadiusPixels * 0.11;
  placeFlake(drawing, bottomFlakePicture, centreX - flakeRadiusPixels * 0.14, centreY + flakeRadiusPixels * 0.10, 0, pixelRatio);
  placeFlake(drawing, topFlakePicture, centreX + flakeRadiusPixels * 0.22, centreY - flakeRadiusPixels * 0.08, twistDegrees, pixelRatio);

  twistReading.textContent = twistDegrees.toFixed(1) + "°";
  periodReading.textContent = calculateMoirePeriodNm(twistDegrees).toFixed(1) + " nm";
}


// Rebuild both flake pictures. This runs at the start and whenever the window changes size.
function prepareFlakes() {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const width = latticeCanvas.clientWidth;
  const height = latticeCanvas.clientHeight;
  latticeCanvas.width = Math.round(width * pixelRatio);
  latticeCanvas.height = Math.round(height * pixelRatio);

  // Both flakes together are about 2.45 radii wide and 1.95 radii tall, so this fits them inside
  flakeRadiusPixels = Math.min(width / 2.45, height / 1.95);

  // Pick the dot spacing from the flake size, within the limits set at the top of this file
  const spacingForThisSize = flakeRadiusPixels / atomsPerFlakeRadius;
  const wse2SpacingPixels = Math.max(smallestSpacingPixels, Math.min(largestSpacingPixels, spacingForThisSize));

  // Keep the true size ratio between the two crystals, because the moiré period depends on it
  const ws2SpacingPixels = wse2SpacingPixels * ws2SpacingNm / wse2SpacingNm;
  bottomFlakePicture = drawFlakePicture(bottomFlakeOutline, flakeRadiusPixels, wse2SpacingPixels, bottomAtomColour, bottomFlakeTint, pixelRatio);
  topFlakePicture = drawFlakePicture(topFlakeOutline, flakeRadiusPixels, ws2SpacingPixels, topAtomColour, topFlakeTint, pixelRatio);

  showTwist(Number(twistSlider.value));
}


// Turn the top flake from the starting angle to the resting angle once, when the page opens
function playOpeningMotion() {
  const startTime = performance.now();
  openingMotionIsRunning = true;

  function drawNextFrame(currentTime) {
    // Stop straight away if the visitor has already grabbed the slider
    if (!openingMotionIsRunning) {
      return;
    }

    // Slow down smoothly towards the end instead of stopping suddenly
    const elapsedTime = Math.max(0, currentTime - startTime);
    const progress = Math.min(1, elapsedTime / openingMotionMilliseconds);
    const easedProgress = 1 - Math.pow(1 - progress, 4);
    const twistDegrees = startingTwistDegrees + (restingTwistDegrees - startingTwistDegrees) * easedProgress;
    twistSlider.value = twistDegrees;
    showTwist(twistDegrees);

    if (progress < 1) {
      requestAnimationFrame(drawNextFrame);
    } else {
      openingMotionIsRunning = false;
    }
  }

  requestAnimationFrame(drawNextFrame);
}


// Draw one of the small electron pictures in the research section.
// siteSpacing is the distance between moiré sites, and siteHoldsElectron decides which ones are filled.
function drawElectronPicture(pictureId, siteSpacing, showEmptySites, siteHoldsElectron) {
  const picture = document.getElementById(pictureId);
  const pictureWidth = 320;
  const pictureHeight = 220;
  const rowSpacing = siteSpacing * Math.sqrt(3) / 2;
  const rowsEachSide = Math.ceil(pictureHeight / 2 / rowSpacing) + 1;
  const sitesEachSide = Math.ceil(pictureWidth / 2 / siteSpacing) + rowsEachSide;

  for (let row = -rowsEachSide; row <= rowsEachSide; row++) {
    for (let site = -sitesEachSide; site <= sitesEachSide; site++) {
      // Each row is shifted by half a spacing from the row before it, which gives a triangular lattice
      const siteX = pictureWidth / 2 + (site + row / 2) * siteSpacing;
      const siteY = pictureHeight / 2 + row * rowSpacing;

      const siteIsFilled = siteHoldsElectron(site, row);
      if (!siteIsFilled && !showEmptySites) {
        continue;
      }

      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("cx", siteX.toFixed(1));
      circle.setAttribute("cy", siteY.toFixed(1));
      circle.setAttribute("r", siteIsFilled ? 9 : 10);
      circle.setAttribute("class", siteIsFilled ? "electron" : "empty-site");
      picture.appendChild(circle);
    }
  }
}


// Build the path of a sine wave for the waveguide sketch
function buildWavePath(startX, endX, centreY, waveHeight, waveLength) {
  let path = "";
  for (let x = startX; x <= endX; x += 2) {
    const y = centreY + waveHeight * Math.sin((x - startX) / waveLength * Math.PI * 2);
    const command = path === "" ? "M" : "L";
    path += command + x + " " + y.toFixed(1) + " ";
  }
  return path;
}


// In the Mott state every site is filled with one electron
drawElectronPicture("mott-picture", 40, true, function () {
  return true;
});

// At one-third filling, every third site is filled so that no two electrons are neighbours
drawElectronPicture("generalized-wigner-picture", 40, true, function (site, row) {
  const position = site - row;
  return ((position % 3) + 3) % 3 === 0;
});

// A Wigner crystal has no moiré sites under it, so only the widely spaced electrons are drawn
drawElectronPicture("wigner-picture", 66, false, function () {
  return true;
});

// The wave that comes out of the stack is smaller than the one that goes in
document.getElementById("wave-in").setAttribute("d", buildWavePath(24, 262, 200, 20, 60));
document.getElementById("wave-out").setAttribute("d", buildWavePath(456, 696, 200, 9, 60));

// Draw the crystal layers now, and again whenever the space they fill changes size
prepareFlakes();
const latticeSizeWatcher = new ResizeObserver(prepareFlakes);
latticeSizeWatcher.observe(latticeCanvas);

// When the visitor moves the slider, stop the opening motion and follow the slider instead
twistSlider.addEventListener("input", function () {
  openingMotionIsRunning = false;
  showTwist(Number(twistSlider.value));
});

if (!visitorPrefersNoMotion) {
  playOpeningMotion();
}
