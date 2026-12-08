import {PHOTO,NEUTRAL_THEME,cleanDraft} from './template-model';

const {text:ink,accent,surface:pale,background:paper,muted}=NEUTRAL_THEME;
const text=(id,name,x,y,w,h,value,size=16,options={})=>({id,name,kind:'text',x,y,w,h,text:value,size,fill:ink,...options});
const shape=(id,name,x,y,w,h,fill,radius=14)=>({id,name,kind:'shape',x,y,w,h,fill,radius});
const image=(id,name,x,y,w,h,src,extra={})=>({id,name,kind:'image',x,y,w,h,src,...extra});
const heading=(index,title,subtitle)=>[
  text('brand','Brand label',32,27,356,24,'YOUR EVENT',16,{bold:true,align:'left',fill:accent}),
  text('stage','Step label',32,68,350,24,'STEP '+index+' / 6',13,{bold:true,align:'left',fill:accent}),
  text('title','Headline',32,103,356,62,title,40,{bold:true,align:'left'}),
  text('subtitle','Description',32,173,352,53,subtitle,17,{align:'left',fill:muted}),
];
const cta=(wording)=>[
  shape('button-bg','Button background',32,542,356,52,accent,16),
  text('button-copy','Button text',43,545,334,46,wording,18,{bold:true,fill:'#FFFFFF'}),
];
const field=(id,word,y)=>[
  shape(id+'-box',word+' background',32,y,356,49,'#FFFFFF',12),
  text(id,word+' label',48,y+3,326,42,word,16,{align:'left',fill:muted}),
];
const page=(id,title,layers)=>({id,title,background:paper,layers});
const welcome=page('welcome','Welcome',[
  ...heading(1,'Make it yours.','A keepsake with your name on it.'),
  shape('product-panel','Photo backdrop',32,234,356,287,'#FFFFFF',24),
  image('product','Product photo',68,250,284,250,PHOTO),
  ...cta('Get started'),
]);
const fullStarterPages=[
  page('details','Details',[
    ...heading(2,'Your details','Tell us who to link this gift to.'),
    ...field('name','Full name',242),...field('company','Company',301),
    ...field('email','Email address',360),...field('mobile','Mobile number',419),
    ...cta('Choose my gift'),
  ]),
  page('gift','Choose gift',[
    ...heading(3,'Pick your gift','Choose what you’d like to personalise.'),
    shape('gift-card','Gift card',32,242,356,278,'#FFFFFF',22),
    image('product','Product photo',100,252,220,204,PHOTO),
    text('gift-name','Gift name',48,464,324,40,'Travel adaptor',22,{bold:true}),
    ...cta('Personalise'),
  ]),
  page('personalise','Personalise',[
    ...heading(4,'Add your touch','See how your text will look on the gift.'),
    shape('photo-frame','Preview backdrop',32,225,356,211,'#FFFFFF',20),
    image('product','Product photo',100,232,220,194,PHOTO),
    ...field('engraving','Your engraving text',453),...cta('Review my details'),
  ]),
  page('ticket','Collection ticket',[
    ...heading(5,'Your ticket','Show this screen at the collection booth.'),
    shape('ticket-bg','Ticket card',32,253,356,234,pale,25),
    text('sample','Example label',52,292,316,25,'SAMPLE TICKET',14,{bold:true,fill:accent}),
    text('ticket','Example reference',48,331,324,66,'EV-024',49,{bold:true}),
    text('booth','Collection instructions',48,412,324,42,'Keep this reference handy.',17),
    ...cta('Collection info'),
  ]),
  page('done','Done',[
    ...heading(6,'All set.','Thank you for making it yours.'),
    shape('finish-panel','Thank-you card',32,249,356,224,pale,25),
    text('check','Check mark',103,266,214,104,'✓',72,{bold:true,fill:accent}),
    text('thanks','Thank-you note',56,373,308,62,'Enjoy your gift.',25,{bold:true}),
    ...cta('Back to welcome'),
  ]),
];
// Original forms remain functional below the editable branding panel.
export const otherPages=fullStarterPages.map(p=>({...p,layers:p.layers.filter(layer=>['brand','stage','title','subtitle'].includes(layer.id))}));
export const seed=()=>cleanDraft({
  version:2,
  event:{name:'Live Personalisation',start:'',end:'',enabled:false,variants:[{id:'sample-gift',name:'Sample gift',code:'GIFT-01',description:'Replace this with your event product.',colour:'#343B3A',daily:25,total:25}]},
  pages:[welcome,...otherPages],
});
