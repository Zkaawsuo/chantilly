// Mimo : petite boule corail coiffée de chantilly et d'une cerise. Dessin original en SVG.
export const MASCOT_SVG = `
<svg class="mimo" viewBox="0 0 200 215" aria-hidden="true">
  <ellipse class="shadow" cx="100" cy="205" rx="56" ry="8" fill="#000" opacity=".1"/>
  <g class="bod">
    <g class="arm-l"><ellipse cx="30" cy="140" rx="13" ry="22" fill="#F0473A" transform="rotate(25 30 140)"/></g>
    <g class="arm-r"><ellipse cx="170" cy="140" rx="13" ry="22" fill="#F0473A" transform="rotate(-25 170 140)"/></g>
    <ellipse cx="74" cy="192" rx="18" ry="10" fill="#E03B2F"/>
    <ellipse cx="126" cy="192" rx="18" ry="10" fill="#E03B2F"/>
    <path d="M100 52C152 52 180 86 180 128C180 172 146 196 100 196C54 196 20 172 20 128C20 86 48 52 100 52Z" fill="#FF5A47"/>
    <path d="M100 196C146 196 180 172 180 128c0 30-30 56-80 56s-80-26-80-56c0 44 34 68 80 68Z" fill="#E8473A" opacity=".55"/>
    <ellipse cx="100" cy="160" rx="44" ry="26" fill="#FFD9C7" opacity=".55"/>
    <g class="cream">
      <path d="M52 66c-8-14 6-24 18-20 2-14 22-18 30-8 8-10 28-6 30 8 12-4 26 6 18 20-10 10-86 10-96 0Z" fill="#FFFDF8" stroke="#F3DCC6" stroke-width="3"/>
      <path d="M68 44c0-14 14-20 24-14 6-10 24-6 24 6 10 2 12 14 4 18-14 4-44 4-52-10Z" fill="#FFFDF8" stroke="#F3DCC6" stroke-width="3"/>
      <path d="M86 26c2-12 22-14 26-2 2 8-6 12-14 12s-13-4-12-10Z" fill="#FFFDF8" stroke="#F3DCC6" stroke-width="3"/>
      <path d="M104 18c4-8 6-12 14-16" stroke="#3E8E41" stroke-width="3" fill="none" stroke-linecap="round"/>
      <circle cx="104" cy="20" r="10" fill="#E8233F"/>
      <circle cx="100" cy="16" r="3" fill="#fff" opacity=".8"/>
    </g>
    <g class="eyes">
      <ellipse cx="74" cy="112" rx="15" ry="18" fill="#fff"/>
      <ellipse cx="126" cy="112" rx="15" ry="18" fill="#fff"/>
      <g class="pupils">
        <circle cx="76" cy="116" r="8.5" fill="#251F3D"/><circle cx="128" cy="116" r="8.5" fill="#251F3D"/>
        <circle cx="79" cy="112" r="3" fill="#fff"/><circle cx="131" cy="112" r="3" fill="#fff"/>
      </g>
    </g>
    <path class="brow-l" d="M60 88q14-8 26-2" stroke="#251F3D" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path class="brow-r" d="M114 86q12-6 26 2" stroke="#251F3D" stroke-width="5" fill="none" stroke-linecap="round"/>
    <ellipse cx="52" cy="140" rx="11" ry="7" fill="#FF8FA3" opacity=".75"/>
    <ellipse cx="148" cy="140" rx="11" ry="7" fill="#FF8FA3" opacity=".75"/>
    <g class="mouth">
      <g class="m-smile"><path d="M82 138q18 22 36 0Z" fill="#251F3D"/><path d="M90 146q10 6 20 0q-10-4-20 0Z" fill="#FF8FA3"/></g>
      <g class="m-sing"><ellipse cx="100" cy="146" rx="12" ry="15" fill="#251F3D"/><ellipse cx="100" cy="154" rx="7" ry="5" fill="#FF8FA3"/></g>
      <path class="m-smirk" d="M84 144q16 8 34-8" stroke="#251F3D" stroke-width="5" fill="none" stroke-linecap="round"/>
      <ellipse class="m-o" cx="100" cy="146" rx="8" ry="9" fill="#251F3D"/>
      <path class="m-sad" d="M86 150q14-12 28 0" stroke="#251F3D" stroke-width="5" fill="none" stroke-linecap="round"/>
    </g>
  </g>
  <g class="notes-fly" fill="#251F3D">
    <path class="n1" d="M168 60v-22l14-4v18" stroke="#251F3D" stroke-width="3" fill="none"/><circle class="n1" cx="165" cy="61" r="5"/><circle class="n1" cx="179" cy="53" r="5"/>
    <path class="n2" d="M30 50v-18" stroke="#251F3D" stroke-width="3"/><circle class="n2" cx="27" cy="51" r="5"/>
  </g>
</svg>`;

export function mascotHTML(mood = 'happy', size = 'md') {
  return `<div class="mimo-wrap ${size}" data-mood="${mood}">${MASCOT_SVG}</div>`;
}

// Change l'humeur de toutes les mascottes visibles, avec une petite animation
export function setMood(mood, bounce = true) {
  document.querySelectorAll('.mimo-wrap').forEach(w => {
    if (w.dataset.mood !== mood) {
      w.dataset.mood = mood;
      if (bounce) { w.classList.remove('boing'); void w.offsetWidth; w.classList.add('boing'); }
    }
  });
}

// Bouche qui suit le volume de la voix
export function setMouth(open) {
  document.querySelectorAll('.mimo-wrap').forEach(w => w.style.setProperty('--open', Math.max(0, Math.min(1, open)).toFixed(2)));
}
