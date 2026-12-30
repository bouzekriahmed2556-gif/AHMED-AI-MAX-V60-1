const XML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
export function escapeXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => XML_ENTITIES[char]);
}

export function normaliseScenes(text, fallbackTitle = 'AHMED AI MAX') {
  const raw = String(text || '').split(/\r?\n|(?<=[.!؟])\s+/).map(x => x.trim()).filter(Boolean);
  const scenes = (raw.length ? raw : [fallbackTitle]).slice(0, 12).map((line, index) => ({
    title: line.replace(/^(مشهد|scene|shot)\s*\d*\s*[:：-]?\s*/i, '').slice(0, 110) || `المشهد ${index + 1}`,
    index: index + 1,
  }));
  return scenes;
}

export function buildPosterSvg({ title = 'CREATIVE PROJECT', subtitle = 'AN ORIGINAL PRODUCTION', description = '', width = 1080, height = 1350 } = {}) {
  const safeTitle = escapeXml(String(title).slice(0, 120));
  const safeSubtitle = escapeXml(String(subtitle).slice(0, 180));
  const safeDescription = escapeXml(String(description).slice(0, 220));
  const lines = [];
  const words = safeTitle.split(/\s+/);
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > 18 && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  const titleLines = lines.slice(0, 4).map((item, i) => `<text x="84" y="${height * 0.57 + i * 92}" class="title">${item}</text>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#071527"/><stop offset=".52" stop-color="#123d59"/><stop offset="1" stop-color="#07101d"/></linearGradient><radialGradient id="glow"><stop offset="0" stop-color="#66d9ff" stop-opacity=".72"/><stop offset="1" stop-color="#66d9ff" stop-opacity="0"/></radialGradient><pattern id="grid" width="54" height="54" patternUnits="userSpaceOnUse"><path d="M54 0H0V54" fill="none" stroke="#b7efff" stroke-opacity=".09" stroke-width="1"/></pattern></defs>
  <rect width="100%" height="100%" fill="url(#bg)"/><circle cx="${width * .78}" cy="${height * .26}" r="${width * .48}" fill="url(#glow)"/><rect width="100%" height="100%" fill="url(#grid)"/>
  <path d="M70 ${height * .18} L${width - 70} ${height * .18}" stroke="#7be4ff" stroke-opacity=".7" stroke-width="3"/><text x="84" y="${height * .14}" fill="#a8ebff" font-size="25" font-family="Arial,sans-serif" letter-spacing="7">AHMED AI MAX · ORIGINAL WORKS</text>
  <g fill="#fff" font-family="Arial,sans-serif" font-weight="800" font-size="78">${titleLines}</g>
  <text x="88" y="${height * .84}" fill="#bdeeff" font-size="30" font-family="Arial,sans-serif" letter-spacing="4">${safeSubtitle}</text>
  <text x="88" y="${height * .89}" fill="#e7f7ff" font-size="23" font-family="Arial,sans-serif">${safeDescription}</text>
  <path d="M84 ${height - 86}H${width - 84}" stroke="#7be4ff" stroke-opacity=".55" stroke-width="2"/><text x="84" y="${height - 42}" fill="#a8cbd9" font-size="17" font-family="Arial,sans-serif" letter-spacing="3">CONCEPT ART · GENERATED LOCALLY</text>
</svg>`;
}

function bytesToBase64Bytes(view) { return view; }
export function buildWavFile({ durationSeconds = 12, mood = 'cinematic', sampleRate = 22050 } = {}) {
  const duration = Math.max(4, Math.min(45, Number(durationSeconds) || 12));
  const samples = Math.floor(sampleRate * duration);
  const channels = 2;
  const dataBytes = samples * channels * 2;
  const out = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(out);
  const write = (offset, text) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)); };
  write(0, 'RIFF'); view.setUint32(4, 36 + dataBytes, true); write(8, 'WAVE'); write(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true); write(36, 'data'); view.setUint32(40, dataBytes, true);
  const progressions = mood === 'uplifting'
    ? [[220, 261.63, 329.63], [196, 246.94, 293.66], [174.61, 220, 261.63], [196, 246.94, 329.63]]
    : mood === 'minimal' ? [[110, 164.81, 220], [98, 146.83, 196], [123.47, 185, 246.94], [110, 164.81, 220]]
      : [[130.81, 164.81, 196], [110, 146.83, 174.61], [146.83, 185, 220], [123.47, 155.56, 185]];
  let offset = 44;
  for (let i = 0; i < samples; i++) {
    const time = i / sampleRate;
    const chord = progressions[Math.floor(time / 3) % progressions.length];
    const fadeIn = Math.min(1, time / 1.1);
    const fadeOut = Math.min(1, (duration - time) / 1.4);
    const envelope = Math.max(0, Math.min(fadeIn, fadeOut));
    const slowPulse = .72 + .28 * Math.sin(2 * Math.PI * .22 * time);
    const bass = Math.sin(2 * Math.PI * (chord[0] / 2) * time) * .13;
    const pad = chord.reduce((sum, hz, index) => sum + Math.sin(2 * Math.PI * hz * time + index * .21) * [.095, .07, .052][index], 0);
    const shimmerHz = [chord[2] * 2, chord[1] * 2, chord[0] * 3][Math.floor(time / 1.5) % 3];
    const shimmer = Math.sin(2 * Math.PI * shimmerHz * time) * .028 * (0.5 + .5 * Math.sin(2 * Math.PI * .13 * time));
    const stereo = Math.sin(2 * Math.PI * .09 * time) * .12;
    const base = (bass + pad + shimmer) * envelope * slowPulse;
    const left = Math.max(-1, Math.min(1, base * (1 - stereo)));
    const right = Math.max(-1, Math.min(1, base * (1 + stereo)));
    view.setInt16(offset, Math.round(left * 32767), true); offset += 2;
    view.setInt16(offset, Math.round(right * 32767), true); offset += 2;
  }
  return new Uint8Array(out);
}

export function buildObjPackage({ prompt = 'original low-poly concept vehicle' } = {}) {
  const raw = String(prompt || '').slice(0, 1000);
  const lower = raw.toLowerCase();
  const match = (pattern) => pattern.test(lower);
  const kind = match(/airplane|aircraft|plane|طائرة|طيارة/) ? 'aircraft'
    : match(/rocket|spaceship|spacecraft|صاروخ|مركبة فضائية/) ? 'rocket'
      : match(/ship|boat|yacht|سفينة|قارب|يخت/) ? 'ship'
        : match(/house|home|building|tower|منزل|بيت|عمارة|مبنى|برج/) ? 'building'
          : match(/tree|palm|شجرة|نخلة/) ? 'tree'
            : match(/human|person|character|mannequin|إنسان|شخصية|شخص|إنسان آلي/) ? 'character'
              : match(/robot|روبوت/) ? 'robot'
                : match(/table|desk|طاولة|مكتب/) ? 'table'
                  : match(/chair|كرسي/) ? 'chair'
                    : match(/car|vehicle|سيارة|سيارات|مركبة|auto|voiture|racing/) ? 'vehicle'
                      : 'concept-prop';
  const vertices = [], faces = [], materials = new Set();
  const addVertex = (x, y, z) => { vertices.push([x, y, z]); return vertices.length; };
  const addFace = (indices, material) => { materials.add(material); faces.push({ indices, material }); };
  const addBox = (cx, cy, cz, sx, sy, sz, material = 'paint') => {
    const x0=cx-sx/2,x1=cx+sx/2,y0=cy-sy/2,y1=cy+sy/2,z0=cz-sz/2,z1=cz+sz/2;
    const v=[addVertex(x0,y0,z0),addVertex(x1,y0,z0),addVertex(x1,y1,z0),addVertex(x0,y1,z0),addVertex(x0,y0,z1),addVertex(x1,y0,z1),addVertex(x1,y1,z1),addVertex(x0,y1,z1)];
    addFace([v[0],v[3],v[2],v[1]],material); addFace([v[4],v[5],v[6],v[7]],material);
    addFace([v[0],v[1],v[5],v[4]],material); addFace([v[1],v[2],v[6],v[5]],material);
    addFace([v[2],v[3],v[7],v[6]],material); addFace([v[3],v[0],v[4],v[7]],material);
  };
  const addCylinder = (cx,cy,cz,radius,height,material='metal',segments=16,axis='y') => {
    const start=vertices.length+1, rings=[];
    for(const side of [-1,1]){
      const ring=[];
      for(let i=0;i<segments;i++){
        const a=i/segments*Math.PI*2, u=Math.cos(a)*radius, v=Math.sin(a)*radius, h=side*height/2;
        ring.push(axis==='x'?addVertex(cx+h,cy+u,cz+v):axis==='z'?addVertex(cx+u,cy+v,cz+h):addVertex(cx+u,cy+h,cz+v));
      }
      rings.push(ring);
    }
    const c0=axis==='x'?addVertex(cx-height/2,cy,cz):axis==='z'?addVertex(cx,cy,cz-height/2):addVertex(cx,cy-height/2,cz);
    const c1=axis==='x'?addVertex(cx+height/2,cy,cz):axis==='z'?addVertex(cx,cy,cz+height/2):addVertex(cx,cy+height/2,cz);
    for(let i=0;i<segments;i++){const n=(i+1)%segments;addFace([rings[0][i],rings[0][n],rings[1][n],rings[1][i]],material);addFace([c0,rings[0][n],rings[0][i]],material);addFace([c1,rings[1][i],rings[1][n]],material);}
  };
  const addCone = (cx,cy,cz,radius,height,material='paint',segments=16,axis='y') => {
    const ring=[];for(let i=0;i<segments;i++){const a=i/segments*Math.PI*2,u=Math.cos(a)*radius,v=Math.sin(a)*radius;ring.push(axis==='x'?addVertex(cx-height/2,cy+u,cz+v):axis==='z'?addVertex(cx+u,cy+v,cz-height/2):addVertex(cx+u,cy-height/2,cz+v));}
    const tip=axis==='x'?addVertex(cx+height/2,cy,cz):axis==='z'?addVertex(cx,cy,cz+height/2):addVertex(cx,cy+height/2,cz);
    const center=axis==='x'?addVertex(cx-height/2,cy,cz):axis==='z'?addVertex(cx,cy,cz-height/2):addVertex(cx,cy-height/2,cz);
    for(let i=0;i<segments;i++){const n=(i+1)%segments;addFace([ring[i],ring[n],tip],material);addFace([center,ring[n],ring[i]],'trim');}
  };
  const addSphere = (cx,cy,cz,radius,material='paint',segments=12,rings=8) => {
    const ids=[];
    for(let j=0;j<=rings;j++){const phi=Math.PI*j/rings,row=[];for(let i=0;i<segments;i++){const theta=2*Math.PI*i/segments;row.push(addVertex(cx+radius*Math.sin(phi)*Math.cos(theta),cy+radius*Math.cos(phi),cz+radius*Math.sin(phi)*Math.sin(theta)));}ids.push(row);}
    for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){const n=(i+1)%segments;addFace([ids[j][i],ids[j+1][i],ids[j+1][n],ids[j][n]],material);}
  };
  const addWheel = (cx,cy,cz,radius,depth,material='rubber',segments=16) => addCylinder(cx,cy,cz,radius,depth,material,segments,'z');

  if (kind === 'vehicle') {
    addBox(0,.62,0,2.8,.58,1.25,'paint'); addBox(-.12,1.08,0,1.42,.58,1.08,'glass');
    addBox(1.42,.55,0,.18,.34,1.32,'trim'); addBox(-1.42,.55,0,.18,.34,1.32,'trim');
    for(const x of [-.92,.92])for(const z of [-.68,.68]){addWheel(x,.38,z,.39,.2,'rubber');addWheel(x,.38,z+(z>0?.105:-.105),.19,.018,'metal',12);}
    addBox(1.52,.7,-.37,.09,.13,.18,'light');addBox(1.52,.7,.37,.09,.13,.18,'light');
    addBox(-1.48,.72,-.38,.07,.12,.16,'light');addBox(-1.48,.72,.38,.07,.12,.16,'light');
  } else if (kind === 'aircraft') {
    addCylinder(0,.85,0,.34,4.1,'paint',18,'x'); addCone(2.25,.85,0,.34,.65,'light',18,'x');
    addBox(-.05,.78,0,1.35,.13,8.2,'paint'); addBox(-1.62,.9,0,.82,.1,2.35,'paint');
    addBox(-1.65,1.2,0,.12,.58,.16,'trim');
    addBox(-1.05,.72,-.42,.9,.55,.1,'glass'); addBox(-1.05,.72,.42,.9,.55,.1,'glass');
    for(const z of [-.55,.55]){addCylinder(-.55,.36,z,.16,.9,'metal',12,'z');addBox(-.55,.15,z,.55,.12,.55,'rubber');}
    addCylinder(-1.95,.95,0,.22,.13,'metal',12,'x');
  } else if (kind === 'rocket') {
    addCylinder(0,0,0,.62,3.4,'paint',20,'y'); addCone(0,2.05,0,.62,.95,'light',20,'y');
    for(const z of [-.48,.48])addBox(0,-1.15,z,.9,1.05,.12,'trim');
    addCylinder(0,-1.8,0,.31,.58,'metal',16,'y');
    for(let i=0;i<3;i++){const a=i*2*Math.PI/3;addBox(Math.cos(a)*.54,-1.05,Math.sin(a)*.54,.34,.9,.34,'light');}
    addSphere(0,.55,.61,.22,'glass',12,8);
  } else if (kind === 'ship') {
    addBox(0,.15,0,4.2,.55,1.55,'paint'); addBox(-.15,.62,0,2.4,.45,1.25,'trim');
    addBox(-.5,1.02,0,1.35,.35,.95,'paint');
    for(const z of [-.42,0,.42])addBox(.2,1.04,z,.15,.13,.08,'glass');
    addCylinder(-.9,1.45,0,.055,1.2,'metal',10,'y'); addBox(-.9,1.82,0,.8,.08,.05,'light');
    addCone(2.1,.1,0,.55,.9,'trim',16,'x');
  } else if (kind === 'building') {
    addBox(0,1,0,3.4,2,2.5,'paint'); addBox(0,2.08,0,3.65,.18,2.75,'trim');
    for(const y of [.45,1.05,1.65])for(const x of [-1.15,-.38,.38,1.15]){addBox(x,y,1.27,.36,.34,.045,'glass');addBox(x,y,-1.27,.36,.34,.045,'glass');}
    for(const z of [-.82,0,.82])for(const x of [-1.73,1.73])addBox(x,.9,z,.045,.32,.3,'glass');
    addBox(0,2.42,0,1.3,.52,1.15,'trim'); addCone(0,2.92,0,.95,.68,'paint',4,'y');
    addBox(0,.25,1.28,.6,.5,.05,'metal');
  } else if (kind === 'tree') {
    addCylinder(0,.9,0,.18,1.8,'wood',12,'y');
    addCone(0,2.15,0,.95,1.9,'leaf',12,'y'); addCone(0,2.85,0,.72,1.45,'leaf',12,'y');
    addCone(0,3.35,0,.46,1.05,'leaf',12,'y');
  } else if (kind === 'character' || kind === 'robot') {
    const robot=kind==='robot';
    addBox(0,1.55,0,.9,1.15,.48,robot?'metal':'paint');
    addSphere(0,2.45,0,robot?.43:.38,robot?'trim':'skin',14,10);
    addBox(-.62,1.62,0,.28,1.0,.3,'paint');addBox(.62,1.62,0,.28,1.0,.3,'paint');
    addBox(-.24,.55,0,.32,1.0,.34,'trim');addBox(.24,.55,0,.32,1.0,.34,'trim');
    if(robot){addSphere(0,2.48,.35,.08,'light',10,6);addCylinder(0,2.97,0,.045,.35,'metal',8,'y');addSphere(0,3.17,0,.1,'light',10,6);}
    else{addSphere(0,2.52,.34,.055,'trim',8,6);addSphere(-.14,2.52,.33,.035,'trim',8,6);}
    addBox(-.62,1.02,.03,.3,.22,.31,'metal');addBox(.62,1.02,.03,.3,.22,.31,'metal');
  } else if (kind === 'table') {
    addBox(0,1.2,0,2.5,.2,1.5,'paint');for(const x of [-1.05,1.05])for(const z of [-.58,.58])addBox(x,.56,z,.13,1.1,.13,'metal');
  } else if (kind === 'chair') {
    addBox(0,.82,0,1.25,.18,1.15,'paint');addBox(0,1.55,-.48,1.25,1.45,.16,'paint');
    for(const x of [-.5,.5])for(const z of [-.45,.45])addBox(x,.35,z,.12,.7,.12,'metal');
  } else {
    addBox(0,.8,0,1.7,1.6,1.15,'paint');addBox(0,1.68,0,1.1,.16,.78,'trim');
    for(const x of [-.52,.52])for(const z of [-.38,.38])addBox(x,.16,z,.18,.32,.18,'metal');
    addBox(0,.83,.59,.9,.3,.08,'light');addSphere(0,1.9,0,.24,'glass',12,8);
  }

  const materialDefs = {
    paint:'Kd 0.04 0.43 0.68\nKs 0.55 0.55 0.55\nNs 100', glass:'Kd 0.10 0.28 0.36\nKs 0.85 0.85 0.85\nNs 180',
    trim:'Kd 0.08 0.10 0.13\nKs 0.35 0.35 0.35\nNs 60', rubber:'Kd 0.025 0.025 0.03\nKs 0.08 0.08 0.08\nNs 8',
    metal:'Kd 0.42 0.48 0.54\nKs 0.8 0.8 0.8\nNs 120', light:'Kd 0.95 0.68 0.16\nKs 0.7 0.7 0.7\nNs 80',
    wood:'Kd 0.28 0.12 0.045\nKs 0.12 0.08 0.05\nNs 18', leaf:'Kd 0.06 0.32 0.12\nKs 0.12 0.2 0.1\nNs 24', skin:'Kd 0.68 0.42 0.28\nKs 0.18 0.14 0.12\nNs 20'
  };
  const mtl = [...materials].map(name => `newmtl ${name}\n${materialDefs[name] || materialDefs.paint}`).join('\n\n') + '\n';
  // ASCII STL export for interchange/visualisation. Composite concept meshes are not certified watertight or dimensionally accurate.
  const stlTriangles=[];
  const cross=(a,b,c)=>{const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const len=Math.hypot(nx,ny,nz)||1;return [nx/len,ny/len,nz/len]};
  for(const face of faces){for(let i=1;i<face.indices.length-1;i++){const a=vertices[face.indices[0]-1],b=vertices[face.indices[i]-1],c=vertices[face.indices[i+1]-1];const n=cross(a,b,c);stlTriangles.push({n,v:[a,b,c]});}}
  const stl=`solid ahmed_ai_max_${kind}\n${stlTriangles.map(t=>` facet normal ${t.n.map(v=>v.toFixed(7)).join(' ')}\n  outer loop\n${t.v.map(v=>`   vertex ${v.map(n=>n.toFixed(5)).join(' ')}`).join('\n')}\n  endloop\n endfacet`).join('\n')}\nendsolid ahmed_ai_max_${kind}\n`;
  let obj = `# AHMED AI MAX V59 generated low-poly ${kind} mesh\n# Units are arbitrary scene units; inspect scale before manufacturing use.\nmtllib model.mtl\n`;
  for (const [x,y,z] of vertices) obj += `v ${x.toFixed(5)} ${y.toFixed(5)} ${z.toFixed(5)}\n`;
  let active=''; for(const face of faces){if(face.material!==active){active=face.material;obj+=`usemtl ${active}\n`;}obj+=`f ${face.indices.join(' ')}\n`;}
  const blender = `# AHMED AI MAX V59 Blender scene builder\n# Run this script from Blender's Scripting workspace with model.obj beside it.\nimport bpy, os, math\nfrom mathutils import Vector\nroot = os.path.dirname(bpy.data.filepath) if bpy.data.filepath else os.getcwd()\nmodel_path = os.path.join(root, "model.obj")\nif not os.path.isfile(model_path):\n    raise FileNotFoundError("model.obj must be beside this script")\nbpy.ops.wm.obj_import(filepath=model_path)\nscene=bpy.context.scene\nscene.render.engine='BLENDER_EEVEE_NEXT'\nscene.render.resolution_x=1280; scene.render.resolution_y=720; scene.render.resolution_percentage=100\nscene.render.image_settings.file_format='PNG'\n# Frame imported geometry and create a usable camera.\nobjects=[o for o in scene.objects if o.type=='MESH']\nif objects:\n    points=[o.matrix_world @ Vector(corner) for o in objects for corner in o.bound_box]\n    center=sum(points, Vector())/len(points)\n    radius=max((p-center).length for p in points) or 2.0\n    bpy.ops.object.camera_add(location=center+Vector((radius*2.8,radius*2.0,radius*3.2)))\n    camera=bpy.context.object; camera.name='MAX_Render_Camera'; camera.data.lens=52\n    camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler(); scene.camera=camera\n    bpy.ops.object.light_add(type='AREA', location=center+Vector((radius*1.5,radius*2.2,radius*1.4)))\n    key=bpy.context.object; key.data.energy=1800; key.data.shape='DISK'; key.data.size=radius*2.4\n    key.rotation_euler=(center-key.location).to_track_quat('-Z','Y').to_euler()\n    bpy.ops.object.light_add(type='AREA', location=center+Vector((-radius*2,radius*.8,-radius*1.2)))\n    fill=bpy.context.object; fill.data.energy=900; fill.data.size=radius*2\n    fill.rotation_euler=(center-fill.location).to_track_quat('-Z','Y').to_euler()\nscene.world.color=(.08,.08,.08)\nscene.render.filepath=os.path.join(root,'MAX_RENDER.png')\nbpy.ops.render.render(write_still=True)\nprint('MAX_RENDER.png created')\n`;
  const scadBodies = {
    vehicle: `color([0.04,0.43,0.68]) { hull(){translate([-1.35,0.62,0]) cube([2.7,0.48,1.2]); translate([-0.75,1.05,0]) cube([1.5,0.48,1.05]);} }
color([0.02,0.02,0.025]) for(x=[-0.95,0.95]) for(z=[-0.68,0.68]) wheel(x,0.42,z);`,
    aircraft: `color([0.65,0.72,0.78]) { rotate([0,90,0]) cylinder(r=0.3,h=4.2,center=true); cube([1.25,0.12,7.6],center=true); translate([-1.6,0,0]) cube([0.7,0.1,2.0],center=true); }`,
    rocket: `color([0.7,0.74,0.8]) { cylinder(r=0.58,h=3.2,center=true); translate([0,0,1.95]) cylinder(r1=0.58,r2=0,h=0.9); }`,
    ship: `color([0.05,0.25,0.42]) hull(){translate([-2,-0.3,-0.7]) cube([4,0.55,1.4]);translate([-1.5,0.1,-0.5]) cube([3,0.5,1]);} color([0.8,0.82,0.84]) translate([-0.3,0.55,0]) cube([1.4,0.6,0.9],center=true);`,
    building: `color([0.55,0.62,0.7]) cube([3.4,2.6,2.5],center=true); color([0.1,0.6,0.85]) for(x=[-1.2,-0.4,0.4,1.2]) for(y=[-0.8,0,0.8]) translate([x,y,1.26]) cube([0.28,0.28,0.04],center=true);`,
    tree: `color([0.35,0.17,0.07]) cylinder(r=0.18,h=1.8); color([0.08,0.38,0.14]) {translate([0,0,2.1]) sphere(r=0.9);translate([0,0,2.8]) sphere(r=0.7);}`,
    character: `color([0.55,0.62,0.7]) {translate([0,0,1.3]) cube([0.85,0.5,1.1],center=true);translate([0,0,2.2]) sphere(r=0.38);for(x=[-0.6,0.6]) translate([x,0,1.25]) cube([0.25,0.32,0.95],center=true);for(x=[-0.22,0.22]) translate([x,0,0.45]) cube([0.3,0.35,0.9],center=true);}`,
    robot: `color([0.55,0.62,0.7]) {translate([0,0,1.3]) cube([0.85,0.5,1.1],center=true);translate([0,0,2.2]) sphere(r=0.38);for(x=[-0.6,0.6]) translate([x,0,1.25]) cube([0.25,0.32,0.95],center=true);for(x=[-0.22,0.22]) translate([x,0,0.45]) cube([0.3,0.35,0.9],center=true);}`,
    table: `color([0.45,0.25,0.1]) {translate([0,0,1.1]) cube([2.5,1.5,0.18],center=true);for(x=[-1,1])for(y=[-0.55,0.55]) translate([x,y,0.5]) cube([0.12,0.12,1]);}`,
    chair: `color([0.35,0.22,0.12]) {translate([0,0,0.8]) cube([1.2,1.1,0.16],center=true);translate([0,-0.48,1.45]) cube([1.2,0.16,1.3],center=true);for(x=[-0.5,0.5])for(y=[-0.45,0.45]) translate([x,y,0.35]) cube([0.12,0.12,0.7],center=true);}`,
    'concept-prop': `color([0.3,0.55,0.72]) {cube([1.6,1.1,1.3],center=true);translate([0,0,0.78]) sphere(r=0.25);}`
  };
  const scadBody = scadBodies[kind] || scadBodies['concept-prop'];
  const scad = `// AHMED AI MAX V59 parametric concept model\n// Edit scale_factor and shape dimensions in OpenSCAD. Units are arbitrary until assigned.\n$fn = 48;\nscale_factor = 1.0;\nmodule wheel(x,y,z,r=0.19,w=0.16){ translate([x,y,z]) rotate([90,0,0]) cylinder(r=r,h=w,center=true); }\nmodule model(){\n  scale([scale_factor,scale_factor,scale_factor]) {\n    ${scadBody}\n  }\n}\nmodel();\n`;
  const readme = `# MAX 3D WORLD generated asset\n\n- Kind: ${kind}\n- Formats: OBJ + MTL + ASCII STL + parametric OpenSCAD source\n- Geometry: ${vertices.length} vertices, ${faces.length} faces, ${stlTriangles.length} triangles\n- Units: arbitrary scene units; OpenSCAD dimensions are editable concept parameters, not certified engineering dimensions.\n\n## Open\nKeep model.obj and model.mtl together and import model.obj in Blender. Open model.scad in OpenSCAD to adjust the supplied parametric concept. If OpenSCAD CLI is installed, use ` + '`openscad -o model-export.stl model.scad`' + ` to export the SCAD design. Use import-and-render.py in Blender to generate MAX_RENDER.png.\n\n## Limits\nThis is a procedural concept model, not a dimensionally certified CAD model. The OBJ/STL mesh is not guaranteed watertight, toleranced or suitable for manufacturing, structural analysis or safety-critical work. Rebuild and validate dimensions in professional CAD before use.\n\n## Prompt\n${raw}\n`;
  return { obj, mtl, stl, scad, blender, readme, vertexCount:vertices.length, faceCount:faces.length, triangleCount:stlTriangles.length, kind };
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
  return (crc ^ 0xffffffff) >>> 0;
}
export function buildStoredZip(files) {
  const enc = new TextEncoder();
  const local = [], central = [];
  let offset = 0;
  const p16 = v => [v & 255, (v >>> 8) & 255];
  const p32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const [name, content] of files) {
    const n = enc.encode(name);
    const d = content instanceof Uint8Array ? content : enc.encode(String(content));
    if (n.length > 200 || d.length > 20 * 1024 * 1024) throw new Error('Media archive file exceeds its safe limit.');
    const crc = crc32(d);
    const head = new Uint8Array([...p32(0x04034b50), ...p16(20), ...p16(0x800), ...p16(0), ...p16(0), ...p16(0), ...p32(crc), ...p32(d.length), ...p32(d.length), ...p16(n.length), ...p16(0), ...n, ...d]);
    local.push(head);
    const directory = new Uint8Array([...p32(0x02014b50), ...p16(20), ...p16(20), ...p16(0x800), ...p16(0), ...p16(0), ...p16(0), ...p32(crc), ...p32(d.length), ...p32(d.length), ...p16(n.length), ...p16(0), ...p16(0), ...p16(0), ...p16(0), ...p32(0), ...p32(offset), ...n]);
    central.push(directory);
    offset += head.length;
  }
  const centralSize = central.reduce((sum, item) => sum + item.length, 0);
  const end = new Uint8Array([...p32(0x06054b50), ...p16(0), ...p16(0), ...p16(files.length), ...p16(files.length), ...p32(centralSize), ...p32(offset), ...p16(0)]);
  return new Uint8Array([...local.flatMap(x => [...x]), ...central.flatMap(x => [...x]), ...end]);
}
