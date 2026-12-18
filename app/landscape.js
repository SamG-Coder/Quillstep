// Resolution-independent illustration. Fixed seed keeps the cover stable across edits.
function landscape() {
  let seed=796;
  const rnd=()=> (seed=seed*16807%2147483647)/2147483647;
  let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 244" preserveAspectRatio="xMidYMid slice" width="100%" height="100%">';
  const gradient=(id,first,last)=>'<linearGradient id="'+id+'" x1="0" x2="0" y1="0" y2="1"><stop stop-color="'+first+'"/><stop offset="1" stop-color="'+last+'"/></linearGradient>';
  svg+='<defs>'+gradient('sky','#b4b5f7','#ffddc8')+gradient('reflection','#ffcdb8','#a3aff0')+
    '<radialGradient id="glow"><stop stop-color="#ffcd94"/><stop offset="1" stop-color="#ffd1bf" stop-opacity="0"/></radialGradient></defs>'+
    '<path fill="url(#sky)" d="M0 0H1080V171H0Z"/><ellipse fill="url(#glow)" cx="685" cy="106" rx="290" ry="210"/>'+
    '<circle fill="#fff6d6" cx="685" cy="102" r="48"/>';
  function path(fill,d){svg+='<path fill="'+fill+'" d="'+d+'"/>';}
  for(const [x,y,w] of [[160,42,166],[200,48,175],[416,80,98],[820,34,110],[724,81,115],[525,59,73]]) {
    path('#fff9f454','M'+x+' '+y+'q'+w/2+' -5 '+w+' -1q-'+w/2+' 2 -'+w+' 1');
  }
  function mountain(color,points,roughness,end=175) {
    let d='M0 '+end;
    for(let i=1;i<points.length;i++) {
      let [x,y]=points[i-1],[x2,y2]=points[i];
      for(let a=x;a<x2;a+=2){
        const t=(a-x)/(x2-x);
        d+='L'+a+' '+(y+(y2-y)*t+roughness*(rnd()+.6*Math.sin(a/7)+Math.sin(a/16))).toFixed(1);
      }
    }
    path(color,d+'L1080 '+points.at(-1)[1]+'V'+end+'Z');
  }
  mountain('#c3a8d4',[[0,64],[202,112],[372,77],[456,96],[526,83],[553,88],[580,78],[615,101],[680,122],[739,108],[805,62],[850,108],[1080,48]],2.7);
  mountain('#a496d5',[[0,94],[123,53],[230,98],[303,64],[410,126],[473,114],[506,107],[600,136],[736,116],[788,100],[873,51],[917,72],[980,40],[1080,24]],3);
  mountain('#807dc5',[[0,36],[102,74],[198,85],[250,113],[299,101],[410,145],[488,131],[592,157],[785,128],[852,94],[906,114],[1010,68],[1080,56]],2);
  path('url(#reflection)','M0 153H1080V244H0Z');
  for(let i=0;i<156;i++) {
    let x=155+rnd()*857,y=154+rnd()*90;
    path(i%3?'#fff8ee63':'#8a7fcb66','M'+x+' '+y+'h'+(4+rnd()*86)+'l-8 1Z');
  }
  for(let i=0;i<60;i++) {
    let t=rnd(), x=687+(rnd()-.5)*(t*140+32);
    path('#fff6c688','M'+x+' '+(154+t*82)+'h'+(5+rnd()*29)+'l-4 1Z');
  }
  function trees(color,x0,x1,base,tip,size,count) {
    let bank='M'+x0+' '+tip;
    for(let i=0;i<count;i++) {
      const t=i/count,x=x0+(x1-x0)*t, y=base+(tip-base)*t+Math.sin(t*11)*4;
      bank+='L'+x+' '+y;
      let h=(1-t)*size*(.14+rnd()*.88)+2;
      let d='M'+x+' '+(y-h);
      for(const s of [1,-1]) {
        const branch=[];
        for(let j=1;j<=8;j++){
          let f=j/8;
          branch.push('L'+(x+s*h*.19*f*(.8+.4*rnd()))+' '+(y-h+h*f));
          branch.push('L'+(x+s*h*.055*f)+' '+(y-h+h*f*.88));
        }
        d+=s===1?branch.join('')+'L'+x+' '+(y+3):branch.reverse().join('');
      }
      path(color,d+'Z');
    }
    path(color,bank+'L'+x1+' '+tip+'Z');
  }
  // Distant shores taper into the lake.
  path('#6264ab','M0 80Q210 119 315 127T566 157L0 168Z');
  path('#585da8','M1080 75L933 132L765 160L1080 168Z');
  path('#3f4788','M0 98L277 156L480 172L0 183Z');
  path('#36427e','M1080 84L957 160L805 185L1080 194Z');
  // A foreground bank on each side with irregular banks of fir trees.
  trees('#464e95',0,425,115,171,55,148);
  trees('#444b90',1080,821,111,175,65,121);
  trees('#303968',0,337,138,197,102,84);
  trees('#2d356b',1080,889,132,202,110,65);
  trees('#1e2853',0,242,174,247,171,39);
  trees('#20284f',1080,951,171,248,160,27);
  path('#242c58','M0 191Q173 196 321 244H0Z');
  path('#232b53','M1080 196L872 244H1080Z');
  svg+='<g stroke="#4c4874" stroke-linecap="round" fill="none" stroke-width="2.3">';
  for(let [x,y,z] of [[416,44,9],[443,31,6],[462,48,7],[488,34,4]]) {
    svg+='<path d="M'+(x-z)+' '+(y-3)+'q'+(z*.65)+' 0 '+z+' 4q'+(z*.55)+' -5 '+z+' -5"/>';
  }
  return svg.replace(/(\.\d)\d+/g,'$1')+'</g></svg>';
}
