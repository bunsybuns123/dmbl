"use strict";

// The mesh is a sheet seen from above its leading edge. Positive z faces the viewer.
(() => {
  const canvas = document.getElementById("ribbon");
  const vertex = `#version 300 es
    precision highp float;
    uniform float t;
    uniform vec3 cursor;
    uniform float aspect;
    out vec2 uv;
    out vec3 world;

    out vec3 normal;
    vec3 surface(float u, float v) {
      float sway = .35*sin(.24*t)+.18*sin(.41*t);
      float crest = smoothstep(.34,1.05,u);
      float roll = 6.7*u + 3.9*v + .48*sin(.31*t) + .21*sin(.53*t+3.*v);
      float x = u + .10*sin(3.9*v+2.7*u+sway);
      float y = .83 - .48*crest + .52*(v-.5)
              + .135*sin(roll-1.7)
              + .072*sin(9.2*u-4.1*v+.37*t)
              + .042*cos(10.5*v+4.9*u-.19*t);
      float z = .53*(v-.5)+.095*cos(roll)+.062*sin(9.*u-2.*v-.28*t);
      vec2 delta = cursor.xy-vec2(x,y);
      float attraction = cursor.z*exp(-10.*dot(delta*vec2(aspect,1.),delta*vec2(aspect,1.)));
      z += .052*attraction;
      vec2 pos = vec2(x,y) + .17*delta*attraction + (cursor.xy-.5)*cursor.z*z*.12;
      return vec3((pos.x-.5)*aspect,.5-pos.y,z);
    }

    void main() {
      const int columns = 144;
      const int bands = 64;
      int row = gl_VertexID / ((columns+1)*2);
      int col = (gl_VertexID/2) % (columns+1);
      // Adjacent strips share their end vertex, so the mesh takes one draw call.
      if ((row & 1) == 1) col = columns-col;
      float u = mix(-.26,1.3,float(col)/float(columns));
      float v = float(row+(gl_VertexID & 1))/float(bands);
      uv = vec2(u,v);
      world = surface(u,v);
      vec3 du = surface(u+.0005,v)-world;
      vec3 dv = surface(u,v+.0005)-world;
      normal = normalize(cross(dv,du));
      float z = world.z;
      float w = 1.-.56*z;
      gl_Position = vec4(2.*world.x/aspect,2.*world.y,-z,w);
    }`;

  const fragment = `#version 300 es
    precision highp float;
    in vec2 uv;
    in vec3 world, normal;
    uniform float t, light, entry;
    out vec4 color;

    float bell(float x) {return exp(-x*x);}
    float glint(vec2 p, float phase, float strand) {
      float d = p.x - (phase*1.65-.25);
      return bell((p.y-strand)*165.)*(bell(d*12.)+.8*bell(d*64.));
    }
    void main() {
      vec3 n = normalize(normal);
      vec3 eye = normalize(vec3(0.,0.,1.79)-world);
      float rim = 1.-abs(dot(n,eye));
      float arc = uv.x*7.2-uv.y*4.4+.42*t;
      float shift = .48 + .32*sin(arc+.85*n.x) + .20*n.y;
      vec3 teal = mix(vec3(.015,.74,.66),vec3(.025,.57,.53),light);
      vec3 blue = mix(vec3(.14,.46,1.),vec3(.33,.64,.94),light);
      vec3 violet = mix(vec3(.65,.39,1.),vec3(.69,.46,.88),light);
      vec3 hue = mix(teal,blue,smoothstep(.22,.74,shift));
      hue = mix(hue,violet,smoothstep(.69,.99,shift));
      float reflection = bell(4.*(n.x+.35*sin(arc*.76)+.23*n.y));
      float silk = .5+.5*cos(31.*uv.y+5.*sin(4.2*uv.x+.35*t)+.3*t);
      float luster = bell(10.*(n.y+.18*sin(arc)-.38));
      float shine = .44*reflection+.52*rim*rim+.16*silk+.29*luster;
      vec3 pearl = mix(vec3(.70,1.,1.),vec3(1.,.98,.96),light);
      // Integrate subpixel filaments into a smooth sheen instead of aliasing at folds.
      float line = uv.y*112.;
      float footprint = max(fwidth(line),.001);
      float distanceToLine = abs(fract(line+.5)-.5);
      float thread = 1.-smoothstep(.0,1.02,distanceToLine/footprint);
      thread = mix(thread,.32,smoothstep(.24,.69,footprint));
      float edge = bell(uv.y*120.)+bell((1.-uv.y)*120.);
      float spark = glint(uv,fract(t/10.7+.23),.82)+glint(uv,fract(t/13.3+.68),.28);
      float glow = smoothstep(.15,1.,shine);
      vec3 rgb = mix(hue,pearl,.44*glow+.25*edge);
      rgb *= .57+.5*glow+.25*thread;
      rgb += (spark+.12*luster+.18*rim*rim)*pearl;
      float opacity = (.064+.23*shine+.48*thread+.24*edge+.7*spark)*(.68+.48*shine);
      float reveal = smoothstep(0.,.8,entry*1.45-.55*(1.-uv.x));
      color = vec4(rgb,clamp(opacity*reveal,0.,.94));
    }`;

  let gl, program, locations, frame = 0, last = 0, elapsed = 0;
  let quality = 1, interval = 0, samples = 0, slow = 0;
  const target = [.5,.5,0], pointer = [...target];
  const root = document.documentElement;
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }

  function initialize() {
    gl = canvas.getContext("webgl2", {alpha:true, depth:false, stencil:false,
      antialias:true, failIfMajorPerformanceCaveat:true, powerPreference:"low-power"});
    if (!gl) return fallback();
    program = gl.createProgram();
    compile(gl.VERTEX_SHADER, vertex);
    compile(gl.FRAGMENT_SHADER, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      console.warn("Ribbon shader unavailable",gl.getProgramInfoLog(program));
      return fallback();
    }
    locations = {};
    for (const key of ["t","cursor","aspect","entry","light"]) locations[key] = gl.getUniformLocation(program,key);
    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    canvas.dataset.renderer = "webgl";
    sync();
  }

  function fallback() {
    cancelAnimationFrame(frame);
    frame = 0;
    canvas.dataset.renderer = "fallback";
  }

  function resize() {
    const scale = Math.min(devicePixelRatio,1.75,Math.sqrt(1900000/(innerWidth*innerHeight)))*quality;
    const w = Math.max(1,Math.round(innerWidth*scale)), h = Math.max(1,Math.round(innerHeight*scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0,0,w,h);
    gl.uniform1f(locations.aspect,w/h);
  }

  function draw() {
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(locations.t,elapsed);
    gl.uniform1f(locations.light,root.dataset.dark === "true" ? 0 : 1);
    gl.uniform1f(locations.entry,Math.min(1,elapsed/1.2));
    gl.uniform3fv(locations.cursor,pointer);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,64*145*2);
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const dt = now-last;
    if (dt < Math.max(15,interval)) return;
    if (last && !interval) {
      if (dt > 24) slow++;
      if (++samples === 60) {
        if (slow > 18) {
          if (quality > .7) { quality *= .8; resize(); }
          else interval = 32;
        }
        samples = slow = 0;
      }
    }
    last = now;
    const delta = Math.min(dt,100)/1000;
    elapsed += delta;
    for (let i=0;i<3;i++) pointer[i] += (target[i]-pointer[i])*(1-Math.exp(-delta*5));
    draw();
  }

  function sync() {
    cancelAnimationFrame(frame);
    frame = last = 0;
    if (document.hidden || canvas.dataset.renderer !== "webgl") return;
    resize();
    if (!motionEnabled()) {
      elapsed = Math.max(elapsed,1.2);
      pointer[2] = target[2] = 0;
      draw();
    } else {
      frame = requestAnimationFrame(tick);
    }
  }

  document.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse" || !motionEnabled()) return;
    target[0] = e.clientX/innerWidth;
    target[1] = e.clientY/innerHeight;
    target[2] = 1;
  });
  document.addEventListener("pointerleave", () => {target[2]=0;});
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("resize", () => {
    quality = 1;
    interval = samples = slow = 0;
    sync();
  });
  reducedMotion.addEventListener("change", sync);
  new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:["data-dark","data-full","data-reduce"]});
  canvas.addEventListener("webglcontextlost", e => {e.preventDefault();fallback();});
  canvas.addEventListener("webglcontextrestored", initialize);
  initialize();
})();
