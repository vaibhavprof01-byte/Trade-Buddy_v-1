(function(){
  'use strict';
  const React=window.React;
  const ReactDOM=window.ReactDOM;
  const h=React.createElement;
  const Component=React.Component;
  const Group=({children})=>h('span',{style:{display:'contents'}},children);
  const categories=['Books','Electronics','Campus Items','Other'];
  const listingTypes=['Sell','Trade','Sell or Trade','Rent'];
  const rentalPeriods=['Per Day','Per Week','Exam Week','Per Month','Per Semester'];
  const displayPrice=i=>i.listing_type==='Rent'&&i.rental_period?`${i.price} / ${i.rental_period.replace(/^Per /i,'')}`:i.price;

  const getPath=()=>{let p=window.location.pathname.replace(/\/$/,'')||'/';if(p==='/index.html')return '/';if(p.endsWith('.html'))p=p.slice(0,-5)||'/';return p};
  const getQuery=()=>new URLSearchParams(window.location.search);
  const money=v=>{const n=Number(v||0);return Number.isFinite(n)?`₹${n.toLocaleString('en-IN',{maximumFractionDigits:2})}`:String(v||'')};
  const priceText=v=>{const s=String(v||'').trim();if(!s)return s;if(s.startsWith('₹'))return s;return /^\d+(\.\d{1,2})?$/.test(s)?`₹${s}`:s};
  const stars=r=>{const n=Math.max(0,Math.min(5,Math.round(Number(r||0))));return '★★★★★'.split('').map((x,i)=>i<n?'★':'☆').join('')};
  const fmtTime=v=>{try{return new Date(String(v).replace(' ','T')+'Z').toLocaleString()}catch{return v}};

  async function api(url,opts={}){
    let r;
    try{r=await fetch(url,Object.assign({credentials:'include'},opts,{headers:Object.assign({'Content-Type':'application/json'},opts.headers||{})}))}
    catch(e){throw new Error('Backend is not running. Start with npm start and open http://localhost:3000.')}
    const ct=r.headers.get('content-type')||'';
    const d=ct.indexOf('application/json')>=0?await r.json().catch(()=>({})):{};
    if(!r.ok)throw new Error(d.error||`Request failed (${r.status}).`);
    return d;
  }

  function resizeImage(file){
    return new Promise((resolve,reject)=>{
      if(!file)return resolve(null);
      if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type))return reject(new Error('Use PNG, JPG, WEBP or GIF.'));
      const reader=new FileReader();
      reader.onerror=()=>reject(new Error('Unable to read image.'));
      reader.onload=()=>{
        const img=new Image();
        img.onload=()=>{
          const max=1200, scale=Math.min(1,max/Math.max(img.width,img.height));
          const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
          const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
          resolve(canvas.toDataURL('image/jpeg',.84));
        };
        img.onerror=()=>reject(new Error('Unable to decode image.'));
        img.src=reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function ThemeToggle({theme,onToggle}){const label=theme==='dark'?'Switch to light mode':'Switch to dark mode';return h('button',{className:'theme-toggle',type:'button',onClick:onToggle,title:label,'aria-label':label,'aria-pressed':theme==='dark'},theme==='dark'?'☀':'☾')}
  function Notice({message,type}){if(!message)return null;const t=type||'error';return h('div',{className:`form-message ${t}`,role:t==='error'?'alert':'status','aria-live':t==='error'?'assertive':'polite'},message)}
  function Page({children,className=''}){return h('section',{className:`section ${className}`},h('div',{className:'container'},children))}

  const routeTitles={'/':'Trade Buddy | Student Campus Marketplace','/login':'Login | Trade Buddy','/register':'Create Account | Trade Buddy','/browse':'Browse Items | Trade Buddy','/trade':'Create Listing | Trade Buddy','/contact':'Contact Seller | Trade Buddy','/messages':'Messages | Trade Buddy','/notifications':'Notifications | Trade Buddy','/favorites':'Saved Items | Trade Buddy','/profile':'Profile | Trade Buddy','/recommendations':'Discover | Trade Buddy','/settings':'Settings | Trade Buddy','/admin':'Admin | Trade Buddy','/user':'Student Profile | Trade Buddy'};
  class App extends Component{
    constructor(p){super(p);this.state={route:getPath(),search:window.location.search,user:null,warnings:[],showWarningModal:false,loading:true,theme:localStorage.getItem('tradebuddy-theme')||'light',unread:0};this.navigate=this.navigate.bind(this);this.refreshMe=this.refreshMe.bind(this);this.toggleTheme=this.toggleTheme.bind(this);this.onPop=this.onPop.bind(this)}
    onPop(){this.setState({route:getPath(),search:window.location.search})}
    componentDidMount(){document.documentElement.dataset.theme=this.state.theme;document.title=routeTitles[this.state.route]||'Trade Buddy';window.addEventListener('popstate',this.onPop);this.refreshMe()}
    componentWillUnmount(){window.removeEventListener('popstate',this.onPop)}
    componentDidCatch(err){console.error(err);this.setState({renderError:err&&err.message||'Something went wrong rendering this page.'})}
    componentDidUpdate(prevP,prevS){if(prevS.theme!==this.state.theme)document.documentElement.dataset.theme=this.state.theme;if(prevS.route!==this.state.route)document.title=routeTitles[this.state.route]||'Trade Buddy'}
    async refreshMe(justLoggedIn){let user=null,warnings=[];try{const d=await api('/api/me');user=d.user||null;warnings=d.warnings||[]}catch(e){}const ackKey=user?'tb_warn_ack_'+user.id:'';const hasUnreadWarn=warnings.some(w=>!w.read_at);const isWarned=Boolean(user&&(user.account_status==='warned'||hasUnreadWarn));const alreadyAcked=ackKey&&!justLoggedIn&&sessionStorage.getItem(ackKey)==='1';this.setState({user,warnings,showWarningModal:Boolean(isWarned&&!alreadyAcked),loading:false},this.refreshUnread)}
    async refreshUnread(){if(!this.state.user)return this.setState({unread:0});try{const d=await api('/api/notifications/unread-count');this.setState({unread:Number(d.count||0)})}catch(e){}}
    navigate(to){window.history.pushState({},'',to);this.setState({route:getPath(),search:window.location.search,renderError:''});window.scrollTo(0,0)}
    toggleTheme(){const t=this.state.theme==='dark'?'light':'dark';localStorage.setItem('tradebuddy-theme',t);this.setState({theme:t})}
    render(){if(this.state.loading)return h('div',{className:'loading-screen',role:'status','aria-live':'polite'},h('div',{className:'motion-card'},h('strong',null,'Trade Buddy'),h('span',{className:'muted'},'Loading…')));return h(Group,null,h('a',{className:'skip-link',href:'#main-content'},'Skip to main content'),h(Nav,{app:this}),h('main',{id:'main-content',tabIndex:-1},this.state.renderError?h(Page,{className:'form-section'},h('div',{className:'form-card narrow'},h('h2',null,'Something went wrong'),h(Notice,{message:this.state.renderError,type:'error'}),h('button',{className:'btn btn-primary',onClick:()=>this.navigate('/')},'Go Home'))):this.route()),h('footer',null,h('div',{className:'container small'},'Trade Buddy • Student Campus Marketplace')),this.renderWarningModal())}
    renderWarningModal(){const u=this.state.user;if(!this.state.showWarningModal||!u)return null;const latest=(this.state.warnings||[])[0];const msg=(latest&&latest.body)||u.ban_reason||'Please follow Trade Buddy campus guidelines.';return h('div',{className:'modal-backdrop',role:'dialog','aria-modal':'true','aria-label':'Account warning'},h('div',{className:'modal-dialog warning-modal'},h('div',{className:'warning-modal-icon','aria-hidden':'true'},'⚠️'),h('h2',null,'Account Warning'),h('p',{className:'warning-modal-body'},msg),h('p',{className:'muted small'},`Warnings on account: ${u.warning_count||1}`),h('div',{className:'actions',style:{justifyContent:'center'}},h('button',{type:'button',className:'btn btn-danger',onClick:async()=>{sessionStorage.setItem('tb_warn_ack_'+u.id,'1');for(const w of (this.state.warnings||[])){if(!w.read_at)await api('/api/notifications/'+w.id+'/read',{method:'POST',body:'{}'}).catch(()=>{});}this.setState({showWarningModal:false},this.refreshUnread)}},'I Understand'))))}
    route(){const p=this.state.route,qs=this.state.search||'',props={app:this,user:this.state.user};if(p==='/'||p==='/index.html')return h(Home,props);if(p==='/login')return h(Auth,{...props,key:'login',register:false});if(p==='/register')return h(Auth,{...props,key:'register',register:true});if(p==='/browse')return h(Browse,props);if(p==='/trade')return h(Trade,{...props,key:'trade'+qs});if(p==='/contact')return h(Contact,{...props,key:'contact'+qs});if(p==='/messages')return h(Messages,{...props,key:'messages'+qs});if(p==='/notifications')return h(Notifications,props);if(p==='/favorites')return h(Favorites,props);if(p==='/profile')return h(Profile,props);if(p==='/recommendations')return h(Recommendations,props);if(p==='/settings')return h(Settings,{...props,key:'settings-'+(this.state.user?this.state.user.id:'guest')});if(p==='/admin')return h(Admin,props);if(p==='/user')return h(UserProfile,{...props,key:'user'+qs});return h(Page,{className:'form-section'},h('div',{className:'form-card narrow'},h('h1',null,'Page not found'),h('button',{className:'btn btn-primary',onClick:()=>this.navigate('/')},'Go Home')))}
  }

  function Nav({app}){
    const u=app.state.user;
    const go=(to,label)=>h('li',{key:to},h('a',{href:to,onClick:e=>{e.preventDefault();app.navigate(to)},className:app.state.route===to?'active':'','aria-current':app.state.route===to?'page':undefined},label));
    const nav=h('nav',{'aria-label':'Primary navigation'},h('ul',{className:'nav-links'},go('/','Home'),go('/browse','Browse'),go('/recommendations','Discover'),u&&u.role!=='admin'?go('/trade','Create Listing'):null,u?go('/messages','Messages'):null,u?go('/profile','Profile'):null));
    const auth=u?h(Group,null,
      h('span',{className:'nav-user'},`Hi, ${u.full_name.split(' ')[0]}`),
      h('a',{className:'nav-icon-link',href:'/notifications','aria-label':app.state.unread?`Notifications (${app.state.unread} unread)`:'Notifications',onClick:e=>{e.preventDefault();app.navigate('/notifications')}},'🔔',app.state.unread?h('span',{className:'notification-badge','aria-hidden':'true'},app.state.unread):null),
      h('a',{className:'nav-icon-link',href:'/favorites','aria-label':'Saved items',onClick:e=>{e.preventDefault();app.navigate('/favorites')}},'♡'),
      h(ThemeToggle,{theme:app.state.theme,onToggle:app.toggleTheme}),
      h('a',{className:'btn btn-outline',href:'/settings',onClick:e=>{e.preventDefault();app.navigate('/settings')}},'Settings'),
      u.role==='admin'?h('a',{className:'btn btn-outline',href:'/admin',onClick:e=>{e.preventDefault();app.navigate('/admin')}},'Admin'):null,
      h('button',{className:'btn btn-primary',onClick:async()=>{await api('/api/logout',{method:'POST',body:'{}'}).catch(()=>{});app.setState({user:null,unread:0});app.navigate('/')}},'Logout')
    ):h(Group,null,
      h(ThemeToggle,{theme:app.state.theme,onToggle:app.toggleTheme}),
      h('a',{className:'btn btn-outline',href:'/login',onClick:e=>{e.preventDefault();app.navigate('/login')}},'Login'),
      h('a',{className:'btn btn-primary',href:'/register',onClick:e=>{e.preventDefault();app.navigate('/register')}},'Create Account')
    );
    return h('header',null,h('div',{className:'container navbar'},h('a',{className:'logo',href:'/',onClick:e=>{e.preventDefault();app.navigate('/')}},h('span',null,'Trade'),'Buddy'),nav,h('div',{className:'auth-nav'},auth)));
  }

  function Home({app,user}){return h('section',{className:'hero'},h('div',{className:'container hero-grid'},
    h('div',null,h('span',{className:'badge'},'Student Campus Marketplace'),h('h1',null,'Trade what you have. ',h('span',{style:{color:'var(--forest)'}},'Get what you need.')),h('p',null,'A campus-first marketplace for textbooks, calculators, electronics, bags and everyday student items.'),h('div',{className:'actions'},h('button',{className:'btn btn-primary',onClick:()=>app.navigate(user?'/browse':'/register')},user?'Browse Campus Items':'Create Your Account'),h('button',{className:'btn btn-outline',onClick:()=>app.navigate(user?'/recommendations':'/login')},user?'See Recommendations':'Login'))),
    h('div',{className:'home-motion'},h('div',{className:'motion-card'},h('h3',null,'Sell smarter'),h('p',{className:'muted'},'Upload a photo, choose quantity, and track reservations.'),h('div',{className:'motion-line'})),h('div',{className:'motion-card'},h('h3',null,'Buy without bidding'),h('p',{className:'muted'},'Inventory reservations prevent two buyers claiming the same units.'),h('div',{className:'motion-chip-row'},h('span',{className:'motion-chip'},'Inventory-safe'),h('span',{className:'motion-chip'},'Campus-ready'))),h('div',{className:'motion-card'},h('h3',null,'Stay connected'),h('p',{className:'muted'},'Message sellers, accept or reject deals, and keep a complete history.'),h('div',{className:'motion-line'})))
  ))}

  class Auth extends Component{
    constructor(p){super(p);this.state={fullName:'',studentId:'',email:'',password:'',message:'',busy:false}}
    async submit(e){e.preventDefault();this.setState({busy:true,message:''});try{const body=this.props.register?{fullName:this.state.fullName,studentId:this.state.studentId,email:this.state.email,password:this.state.password}:{email:this.state.email,password:this.state.password};await api(this.props.register?'/api/register':'/api/login',{method:'POST',body:JSON.stringify(body)});await this.props.app.refreshMe(true);this.props.app.navigate(this.props.app.state.user&&this.props.app.state.user.role==='admin'?'/admin':'/profile')}catch(err){this.setState({message:err.message})}finally{this.setState({busy:false})}}
    render(){
      const r=this.props.register;
      return h(Page,{className:'form-section'},
        h('div',{className:'form-card narrow'},
          h('span',{className:'badge'},r?'Create account':'Student login'),
          h('h1',null,r?'Create your account':'Welcome back'),
          h('p',{className:'muted'},r?'Create your student marketplace account once and keep your history in one place.':'Login once and your listings, conversations and transactions stay connected.'),
          h(Notice,{message:this.state.message}),
          h('form',{className:'form',onSubmit:e=>this.submit(e)},
            r?h(Group,null,
              h('div',{className:'form-group'},h('label',{htmlFor:'auth-name'},'Full name'),h('input',{id:'auth-name',autoComplete:'name',value:this.state.fullName,onChange:e=>this.setState({fullName:e.target.value}),required:true})),
              h('div',{className:'form-group'},h('label',{htmlFor:'auth-student-id'},'Student ID'),h('input',{id:'auth-student-id',value:this.state.studentId,onChange:e=>this.setState({studentId:e.target.value}),required:true}))
            ):null,
            h('div',{className:'form-group'},h('label',{htmlFor:'auth-email'},'Email'),h('input',{id:'auth-email',type:'email',autoComplete:'email',value:this.state.email,onChange:e=>this.setState({email:e.target.value}),required:true})),
            h('div',{className:'form-group'},h('label',{htmlFor:'auth-password'},'Password'),h('input',{id:'auth-password',type:'password',autoComplete:r?'new-password':'current-password',value:this.state.password,onChange:e=>this.setState({password:e.target.value}),minLength:6,required:true})),
            h('button',{className:'btn btn-primary',disabled:this.state.busy},this.state.busy?(r?'Creating…':'Logging in…'):(r?'Create Account':'Login'))
          ),
          h('p',{className:'muted small auth-link'},r?'Already have an account? ':'New student? ',h('a',{href:r?'/login':'/register',onClick:e=>{e.preventDefault();this.props.app.navigate(r?'/login':'/register')}},r?'Login':'Create an account'))
        )
      );
    }
  }

  function LoginRedirect({app}){return h(Page,{className:'form-section'},h('div',{className:'form-card narrow'},h('h2',null,'Login required'),h('p',{className:'muted'},'Please login to continue.'),h('button',{className:'btn btn-primary',onClick:()=>app.navigate('/login')},'Login')))}

  class Browse extends Component{
    constructor(p){super(p);this.state={items:[],saved:{},loading:true,error:'',success:'',search:'',category:'',listingType:'',location:'',minPrice:'',maxPrice:'',modTarget:null,modAction:'warn',modReason:'',modDays:7}}
    componentDidMount(){this.load()}
    async load(){this.setState({loading:true});try{const q=new URLSearchParams({view:'browse'});[['search',this.state.search],['category',this.state.category],['listingType',this.state.listingType],['location',this.state.location],['minPrice',this.state.minPrice],['maxPrice',this.state.maxPrice]].forEach(x=>x[1]&&q.set(x[0],x[1]));const d=await api('/api/listings?'+q.toString());let saved={};if(this.props.user){try{const f=await api('/api/favorites');f.favorites.forEach(x=>saved[x.id]=true)}catch(e){}}this.setState({items:d.listings,saved,loading:false,error:''})}catch(e){this.setState({error:e.message,loading:false})}}
    async fav(id){try{const saved=!!this.state.saved[id];await api('/api/favorites/'+id,{method:saved?'DELETE':'POST',body:'{}'});this.setState({saved:Object.assign({},this.state.saved,{[id]:!saved}),error:''})}catch(e){this.setState({error:e.message})}}
    async adminRemove(id){if(!confirm('Remove this listing from Browse and cancel any active deals?'))return;try{await api('/api/admin/listings/'+id+'/remove',{method:'POST',body:'{}'});this.setState({success:'Listing removed by admin.',error:''});await this.load()}catch(e){this.setState({error:e.message,success:''})}}
    async submitMod(e){e.preventDefault();const t=this.state.modTarget;if(!t)return;try{const res=await api('/api/admin/users/'+t.id+'/moderate',{method:'POST',body:JSON.stringify({action:this.state.modAction,reason:this.state.modReason||'Policy violation',days:Number(this.state.modDays||7)})});this.setState({modTarget:null,success:res.message,error:''});await this.load()}catch(err){this.setState({error:err.message,success:''})}}
    card(i){const full=i.available_quantity<=0;let action=null;if(!i.seller_id)action=h('button',{className:'btn btn-disabled',disabled:true},'Demo Listing');else if(!this.props.user)action=h('button',{className:'btn btn-outline',onClick:()=>this.props.app.navigate('/login')},'Login to Contact');else if(i.is_seller)action=h('button',{className:'btn btn-outline',onClick:()=>this.props.app.navigate('/trade?edit='+i.id)},'Manage Listing');else if(i.can_contact||i.has_active_deal_for_user)action=h('button',{className:'btn btn-outline',onClick:()=>this.props.app.navigate('/contact?id='+i.id)},i.has_active_deal_for_user?'Open Conversation':'Contact / Trade');else if(full)action=h('button',{className:'btn btn-disabled',disabled:true},'Reserved — Not Available');return h('article',{className:`card item-card ${full?'reserved-card':''}`,key:i.id},h('div',{className:'item-image'},i.image_data?h('img',{className:'product-image',src:i.image_data,alt:i.item_name}):h('div',{className:'item-image-placeholder'},i.category)),h('div',{className:'item-content'},full?h('span',{className:'status-badge reserved'},'Fully reserved — no bidding'):null,h('h3',null,i.item_name),h('p',{className:'price'},displayPrice(i)),h('div',{className:'tags'},h('span',{className:'tag'},i.category),h('span',{className:`tag ${i.listing_type==='Rent'?'rent-tag':''}`},i.listing_type),i.listing_type==='Rent'&&i.security_deposit?h('span',{className:'tag deposit-tag'},`Deposit: ${i.security_deposit}`):null,h('span',{className:'tag'},i.location),i.quantity>1?h('span',{className:'tag stock-tag'},`${i.available_quantity}/${i.quantity} available`):null),h('p',{className:'muted small'},i.description),h('p',{className:'muted small'},'Seller: ',i.seller_id?h('a',{className:'seller-link',href:'/user?id='+i.seller_id,onClick:e=>{e.preventDefault();this.props.app.navigate('/user?id='+i.seller_id)}},i.seller_name):i.seller_name),i.product_rating_count?h('p',{className:'muted small'},`Product rating: ${stars(i.product_rating)} ${Number(i.product_rating).toFixed(1)} (${i.product_rating_count})`):null,h('div',{className:'card-actions'},action,this.props.user&&this.props.user.role!=='admin'?h('button',{className:`btn ${this.state.saved[i.id]?'btn-primary':'btn-outline'}`,onClick:()=>this.fav(i.id)},this.state.saved[i.id]?'Saved ♥':'Save ♡'):null),this.props.user&&this.props.user.role==='admin'?h('div',{className:'admin-inline-actions'},h('button',{className:'btn btn-danger btn-sm',onClick:()=>this.adminRemove(i.id)},'Remove Listing'),i.seller_id?h(Group,null,h('button',{className:'btn btn-outline btn-sm',onClick:()=>this.setState({modTarget:{id:i.seller_id,full_name:i.seller_name},modAction:'warn',modReason:'',modDays:7})},'Warn'),h('button',{className:'btn btn-danger btn-sm',onClick:()=>this.setState({modTarget:{id:i.seller_id,full_name:i.seller_name},modAction:'suspend',modReason:'',modDays:7})},'Suspend')):null):null))}
    render(){return h(Page,null,h('div',{className:'page-heading'},h('div',null,h('span',{className:'badge'},'Marketplace'),h('h1',null,'Browse Campus Items'),h('p',{className:'muted'},'Search products, contact sellers, and reserve specific quantities.')),h('button',{className:'btn btn-primary',onClick:()=>this.props.app.navigate('/trade')},'Create Listing')),h('form',{className:'search-box search-box-expanded',role:'search',onSubmit:e=>{e.preventDefault();this.load()}},h('input',{'aria-label':'Search items',placeholder:'Search items…',value:this.state.search,onChange:e=>this.setState({search:e.target.value})}),h('select',{'aria-label':'Category',value:this.state.category,onChange:e=>this.setState({category:e.target.value})},h('option',{value:''},'All categories'),categories.map(c=>h('option',{key:c,value:c},c))),h('select',{'aria-label':'Listing type',value:this.state.listingType,onChange:e=>this.setState({listingType:e.target.value})},h('option',{value:''},'All types'),listingTypes.map(t=>h('option',{key:t,value:t},t))),h('input',{'aria-label':'Campus location',placeholder:'Location',value:this.state.location,onChange:e=>this.setState({location:e.target.value})}),h('input',{'aria-label':'Minimum price in rupees',type:'number',min:'0',placeholder:'Min ₹',value:this.state.minPrice,onChange:e=>this.setState({minPrice:e.target.value})}),h('input',{'aria-label':'Maximum price in rupees',type:'number',min:'0',placeholder:'Max ₹',value:this.state.maxPrice,onChange:e=>this.setState({maxPrice:e.target.value})}),h('button',{type:'submit',className:'btn btn-primary'},'Search')),h(Notice,{message:this.state.success,type:'success'}),h(Notice,{message:this.state.error}),this.state.modTarget?h('div',{className:'card admin-mod-card top-gap',role:'dialog','aria-label':'Moderate seller'},h('div',{className:'listing-card-top'},h('h3',null,`${this.state.modAction==='warn'?'Warn':'Suspend'} Seller: ${this.state.modTarget.full_name}`),h('button',{type:'button',className:'btn btn-outline btn-sm',onClick:()=>this.setState({modTarget:null})},'Close')),h('form',{className:'form top-gap',onSubmit:e=>this.submitMod(e)},this.state.modAction==='suspend'?h('div',{className:'form-group'},h('label',{htmlFor:'br-mod-days'},'Days'),h('input',{id:'br-mod-days',type:'number',min:1,max:365,value:this.state.modDays,onChange:e=>this.setState({modDays:e.target.value}),required:true})):null,h('div',{className:'form-group'},h('label',{htmlFor:'br-mod-reason'},'Reason (shown to student)'),h('textarea',{id:'br-mod-reason',rows:3,value:this.state.modReason,onChange:e=>this.setState({modReason:e.target.value}),required:true})),h('div',{className:'actions'},h('button',{type:'submit',className:'btn btn-danger'},`Confirm ${this.state.modAction==='warn'?'Warning':'Suspension'}`),h('button',{type:'button',className:'btn btn-outline',onClick:()=>this.setState({modTarget:null})},'Cancel')))):null,this.state.loading?h('div',{className:'card'},'Loading listings…'):(this.state.items.length?h('div',{className:'item-grid'},this.state.items.map(i=>this.card(i))):h('div',{className:'card'},h('p',{className:'muted'},'No items match your filters. Try clearing search terms or broadening your price range.'))))}
  }

  class Trade extends Component{
    constructor(p){super(p);this.editId=getQuery().get('edit');this.state={loading:false,busy:false,error:'',preview:null,fileName:'No image selected',form:{itemName:'',category:'',listingType:'Sell',price:'',quantity:1,location:'',description:'',imageData:null,rentalPeriod:'Per Week',securityDeposit:''}}}
    componentDidMount(){if(this.editId)this.loadEdit()}
    async loadEdit(){this.setState({loading:true});try{const d=await api('/api/listings/'+this.editId);const l=d.listing;this.setState({form:{itemName:l.item_name,category:l.category,listingType:l.listing_type,price:l.price,quantity:l.quantity,location:l.location,description:l.description,imageData:l.image_data,rentalPeriod:l.rental_period||'Per Week',securityDeposit:l.security_deposit||''},preview:l.image_data,loading:false})}catch(e){this.setState({error:e.message,loading:false})}}
    set(k,v){this.setState({form:Object.assign({},this.state.form,{[k]:v})})}
    async file(e){const f=e.target.files&&e.target.files[0];if(!f)return;if(f.size>8*1024*1024){this.setState({error:'Image is too large. Please choose an image under 8 MB.'});e.target.value='';return;}this.setState({fileName:f.name,error:''});try{const data=await resizeImage(f);this.set('imageData',data);this.setState({preview:data})}catch(err){this.setState({error:err.message})}}
    async submit(e){e.preventDefault();this.setState({busy:true,error:''});try{const body=Object.assign({},this.state.form,{price:priceText(this.state.form.price),securityDeposit:this.state.form.listingType==='Rent'?priceText(this.state.form.securityDeposit):''});if(this.editId)await api('/api/listings/'+this.editId,{method:'PATCH',body:JSON.stringify(body)});else await api('/api/listings',{method:'POST',body:JSON.stringify(body)});this.props.app.navigate('/profile')}catch(err){this.setState({error:err.message})}finally{this.setState({busy:false})}}
    render(){if(!this.props.user)return h(LoginRedirect,{app:this.props.app});if(this.props.user.role==='admin')return h(Page,{className:'form-section'},h('div',{className:'form-card narrow'},h('h2',null,'Admin Moderation Account'),h('p',{className:'muted'},'Admin accounts are for campus moderation only and cannot create student listings.'),h('button',{className:'btn btn-primary',onClick:()=>this.props.app.navigate('/admin')},'Open Admin Center')));return h(Page,{className:'form-section'},h('div',{className:'form-card'},h('span',{className:'badge'},this.editId?'Manage Listing':'Sell or Trade'),h('h1',null,this.editId?'Edit Listing':'Create a Listing'),h(Notice,{message:this.state.error}),h('form',{className:'form',onSubmit:e=>this.submit(e)},h('div',{className:'form-group'},h('label',{htmlFor:'trade-name'},'Item name'),h('input',{id:'trade-name',value:this.state.form.itemName,onChange:e=>this.set('itemName',e.target.value),required:true})),h('div',{className:'form-group'},h('label',{htmlFor:'trade-category'},'Category'),h('select',{id:'trade-category',value:this.state.form.category,onChange:e=>this.set('category',e.target.value),required:true},h('option',{value:''},'Select category'),categories.map(c=>h('option',{key:c,value:c},c)))),h('div',{className:'form-group'},h('label',{htmlFor:'trade-type'},'Listing type'),h('select',{id:'trade-type',value:this.state.form.listingType,onChange:e=>this.set('listingType',e.target.value)},listingTypes.map(t=>h('option',{key:t,value:t},t)))),h('div',{className:'form-group'},h('label',{htmlFor:'trade-price'},this.state.form.listingType==='Rent'?'Rental fee':'Expected price / trade value'),h('input',{id:'trade-price',value:this.state.form.price,onChange:e=>this.set('price',e.target.value),placeholder:this.state.form.listingType==='Rent'?'e.g. 50':'e.g. 300',required:true}),h('p',{className:'muted small'},'Numeric values become ₹ automatically.')),this.state.form.listingType==='Rent'?h('div',{className:'rent-fields-box'},h('div',{className:'form-group'},h('label',{htmlFor:'trade-rent-period'},'Rental period'),h('select',{id:'trade-rent-period',value:this.state.form.rentalPeriod,onChange:e=>this.set('rentalPeriod',e.target.value)},rentalPeriods.map(rp=>h('option',{key:rp,value:rp},rp)))),h('div',{className:'form-group'},h('label',{htmlFor:'trade-deposit'},'Refundable security deposit (recommended for safety)'),h('input',{id:'trade-deposit',value:this.state.form.securityDeposit,onChange:e=>this.set('securityDeposit',e.target.value),placeholder:'e.g. 200 (returned after item comes back)'})),h('p',{className:'muted small'},'Always inspect the item together at a campus pickup point before returning the deposit.')):null,h('div',{className:'form-group'},h('label',{htmlFor:'trade-qty'},'Quantity available'),h('input',{id:'trade-qty',type:'number',min:1,value:this.state.form.quantity,onChange:e=>this.set('quantity',e.target.value),required:true})),h('div',{className:'form-group'},h('label',{htmlFor:'trade-location'},'Preferred campus meeting area'),h('input',{id:'trade-location',value:this.state.form.location,onChange:e=>this.set('location',e.target.value),required:true})),h('div',{className:'form-group'},h('label',{htmlFor:'listing-image'},'Product photo'),h('div',{className:'file-upload'},h('input',{id:'listing-image',className:'file-input',type:'file',accept:'image/png,image/jpeg,image/webp,image/gif',onChange:e=>this.file(e)}),h('label',{htmlFor:'listing-image',className:'file-picker'},h('span',{className:'file-picker-icon','aria-hidden':'true'},'＋'),h('span',null,h('strong',null,'Choose product image'),h('small',null,'PNG, JPG, WEBP or GIF')))),h('div',{className:'file-name muted small'},this.state.fileName),this.state.preview?h('div',{className:'upload-preview-wrap'},h('img',{className:'upload-preview',src:this.state.preview,alt:'Preview'}),h('button',{type:'button',className:'btn btn-danger',onClick:()=>{this.set('imageData',null);this.setState({preview:null,fileName:'No image selected'})}},'Remove Image')):null),h('div',{className:'form-group'},h('label',{htmlFor:'trade-desc'},'Description'),h('textarea',{id:'trade-desc',rows:5,value:this.state.form.description,onChange:e=>this.set('description',e.target.value),required:true})),h('div',{className:'actions'},h('button',{className:'btn btn-primary',disabled:this.state.busy},this.editId?'Save Changes':'Create Listing'),h('button',{type:'button',className:'btn btn-outline',onClick:()=>this.props.app.navigate('/profile')},'Cancel'))))) }
  }

  class Contact extends Component{
    constructor(p){super(p);this.id=getQuery().get('id');this.state={loading:true,d:null,message:'',messageType:'error',qty:1,busy:false,report:null}}
    componentDidMount(){this.load()}
    async load(){try{const d=await api('/api/listings/'+this.id);this.setState({d:d,loading:false})}catch(e){this.setState({message:e.message,messageType:'error',loading:false})}}
    async send(e){e.preventDefault();this.setState({busy:true,message:''});try{await api('/api/messages',{method:'POST',body:JSON.stringify({listingId:this.id,message:new FormData(e.currentTarget).get('message')})});this.props.app.navigate(`/messages?listingId=${this.id}&userId=${this.state.d.listing.seller_id}`)}catch(err){this.setState({message:err.message,messageType:'error'})}finally{this.setState({busy:false})}}
    async reserve(){try{const d=await api('/api/deals/request',{method:'POST',body:JSON.stringify({listingId:Number(this.id),quantity:Number(this.state.qty)})});this.setState({message:d.message,messageType:'success'});await this.load()}catch(e){this.setState({message:e.message,messageType:'error'})}}
    async report(type,e){e.preventDefault();const f=new FormData(e.currentTarget);const body={reason:f.get('reason'),details:f.get('details')};if(type==='listing')body.listingId=Number(this.id);else body.reportedUserId=Number(this.state.d.listing.seller_id);try{await api('/api/reports',{method:'POST',body:JSON.stringify(body)});this.setState({message:type==='listing'?'Product report submitted to Admin for review.':'Seller report submitted to Admin for review.',messageType:'success',report:null})}catch(err){this.setState({message:err.message,messageType:'error'})}}
    render(){
      if(!this.props.user)return h(LoginRedirect,{app:this.props.app});
      if(this.state.loading)return h(Page,null,h('div',{className:'card'},'Loading product…'));
      if(!this.state.d)return h(Page,null,h(Notice,{message:this.state.message}));
      const d=this.state.d,l=d.listing;
      const productImage=l.image_data?h('img',{className:'large-product-image product-image',src:l.image_data,alt:l.item_name}):h('div',{className:'large-product-image item-image-placeholder'},l.category);
      const reserveBox=d.canContact&&l.available_quantity>0&&!d.buyerDeal?h('div',{className:'deal-box'},
        h('h3',null,'Reserve quantity'),
        h('p',{className:'muted small'},'Reservation is inventory allocation, not bidding.'),
        h('select',{'aria-label':'Quantity to reserve',value:this.state.qty,onChange:e=>this.setState({qty:e.target.value})},Array.from({length:Number(l.available_quantity)},(_,i)=>h('option',{key:i+1,value:i+1},i+1)),
        ),
        h('button',{type:'button',className:'btn btn-outline top-gap',onClick:()=>this.reserve()},'Agree & Reserve')
      ):d.buyerDeal?h('div',{className:'deal-box success'},
        h('strong',null,`You reserved ${d.buyerDeal.quantity} unit(s).`),
        h('button',{type:'button',className:'btn btn-outline top-gap',onClick:()=>this.props.app.navigate(`/messages?listingId=${l.id}&userId=${l.seller_id}`)},'Open Conversation')
      ):null;
      return h(Page,{className:'form-section'},
        h('div',{className:'page-heading'},h('div',null,h('span',{className:'badge'},'Contact Seller'),h('h1',null,l.item_name),h('p',{className:'muted'},'Seller: ',l.seller_id?h('a',{className:'seller-link',href:'/user?id='+l.seller_id,onClick:e=>{e.preventDefault();this.props.app.navigate('/user?id='+l.seller_id)}},l.seller_name):l.seller_name))),
        h(Notice,{message:this.state.message,type:this.state.messageType}),
        h('div',{className:'contact-product-layout'},
          h('div',{className:'card'},productImage,h('h3',null,l.item_name),h('p',{className:'price'},displayPrice(l)),h('p',{className:'muted'},l.description),h('div',{className:'tags'},h('span',{className:'tag'},l.category),h('span',{className:`tag ${l.listing_type==='Rent'?'rent-tag':''}`},l.listing_type),l.listing_type==='Rent'&&l.security_deposit?h('span',{className:'tag deposit-tag'},`Refundable Deposit: ${l.security_deposit}`):null,h('span',{className:'tag'},`${l.available_quantity}/${l.quantity} available`),h('span',{className:'tag'},l.location)),l.listing_type==='Rent'?h('div',{className:'notice'},'Safety tip: Agree on the return date in chat and only pay the refundable deposit at in-person campus handover.'):null),
          h('div',{className:'card'},
            this.state.d.isSeller?h(Group,null,h('h2',null,'Your Listing'),h('p',{className:'muted'},'This is your own product. Manage it from your profile or open an active buyer conversation.'),h('div',{className:'actions'},h('button',{className:'btn btn-primary',onClick:()=>this.props.app.navigate('/trade?edit='+l.id)},'Edit Listing'),h('button',{className:'btn btn-outline',onClick:()=>this.props.app.navigate('/messages')},'Open Conversations'))):h(Group,null,h('h2',null,'Message the seller'),h('form',{className:'form',onSubmit:e=>this.send(e)},h('textarea',{'aria-label':'Message to seller',name:'message',rows:6,placeholder:`Hi ${l.seller_name}, I am interested in ${l.item_name}…`,required:true}),h('button',{className:'btn btn-primary',disabled:this.state.busy},this.state.busy?'Sending…':'Send Message')),reserveBox),
            !this.state.d.isSeller&&h('div',{className:'top-gap'},h('div',{className:'card-actions'},h('button',{type:'button',className:'btn btn-outline',onClick:()=>this.setState({report:'listing'})},'Report Product'),h('button',{type:'button',className:'btn btn-outline',onClick:()=>this.setState({report:'seller'})},'Report Seller')),this.state.report?h('form',{className:'form top-gap',onSubmit:e=>this.report(this.state.report,e)},h('div',{className:'form-group'},h('label',{htmlFor:'report-reason'},'Reason'),h('select',{id:'report-reason',name:'reason',required:true},h('option',{value:''},'Select reason'),h('option',null,'Misleading information'),h('option',null,'Prohibited item'),h('option',null,'Scam or suspicious behavior'),h('option',null,'Wrong price/details'),h('option',null,'Harassment or inappropriate behavior'),h('option',null,'Other'))),h('textarea',{name:'details',rows:3,maxLength:500,placeholder:'Add details…'}),h('button',{className:'btn btn-primary'},'Submit Report')):null)
          )
        )
      );
    }

  }

  class Messages extends Component{
    constructor(p){super(p);this.state={d:null,error:'',reply:'',busy:false};this.load=this.load.bind(this)}
    componentDidMount(){this.load()}
    async load(){const q=getQuery();const lid=q.get('listingId'),uid=q.get('userId');if(!lid||!uid){try{const p=await api('/api/profile');this.setState({inbox:p.messages||[],error:'',d:null})}catch(e){this.setState({error:e.message})}return}try{this.setState({d:await api(`/api/messages/conversation/${lid}/${uid}`),inbox:[],error:''})}catch(e){this.setState({error:e.message})}}
    async send(e){e.preventDefault();this.setState({busy:true});try{await api('/api/messages/reply',{method:'POST',body:JSON.stringify({listingId:this.state.d.listing.id,receiverId:this.state.d.otherUser.id,message:this.state.reply})});this.setState({reply:''});await this.load()}catch(err){this.setState({error:err.message})}finally{this.setState({busy:false})}}
    async deal(action,body){try{await api(`/api/deals/${this.state.d.deal.id}/${action}`,{method:'POST',body:body||'{}'});await this.load();await this.props.app.refreshUnread()}catch(e){this.setState({error:e.message})}}
    render(){
      if(!this.props.user)return h(LoginRedirect,{app:this.props.app});
      const d=this.state.d;
      if(!d){
        const groups={};
        (this.state.inbox||[]).forEach(m=>{const other=m.sender_id===this.props.user.id?m.receiver_id:m.sender_id;const key=String(m.listing_id)+'|'+String(other);if(!groups[key])groups[key]=m;});
        const rows=Object.values(groups);
        return h(Page,null,h('div',{className:'page-heading'},h('div',null,h('span',{className:'badge'},'Messages'),h('h1',null,'Conversations'),h('p',{className:'muted'},'Open a conversation to reply, manage a reservation, or continue a deal.'))),h(Notice,{message:this.state.error}),h('div',{className:'messages-list'},rows.length?rows.map(m=>{const other=m.sender_id===this.props.user.id?m.receiver_id:m.sender_id;return h('button',{key:m.id,className:'card message-card',style:{textAlign:'left'},onClick:()=>this.props.app.navigate(`/messages?listingId=${m.listing_id}&userId=${other}`)},h('h3',null,m.item_name),h('p',{className:'muted'},m.message),h('small',{className:'muted'},m.sender_id===this.props.user.id?'You sent the latest message':`From ${m.sender_name||'student'}`));}):h('div',{className:'card'},'No conversations yet.')));
      }
      const sellerView=this.props.user.id===d.listing.seller_id;
      const dealControls=d.deal?h('div',{className:'deal-box'},
        h('div',{className:'listing-card-top'},
          h('div',null,h('strong',null,`Deal for ${d.deal.quantity} unit(s)`),h('p',{className:'muted small'},`Status: ${d.deal.status}`)),
          h('div',{className:'actions'},
            d.canAcceptDeal?h('button',{className:'btn btn-primary',onClick:()=>this.deal('accept')},'Accept'):null,
            d.canDeclineDeal?h('button',{className:'btn btn-danger',onClick:()=>this.deal('decline')},'Reject'):null,
            d.canCancelDeal?h('button',{className:'btn btn-danger',onClick:()=>this.deal('cancel')},'Cancel'):null,
            d.canReleaseDeal?h('button',{className:'btn btn-outline',onClick:()=>this.deal('release')},'Release'):null,
            d.canCompleteDeal?h(Group,null,d.listing.listing_type==='Rent'?h('button',{className:'btn btn-primary',onClick:()=>this.deal('complete',JSON.stringify({completionType:'rented'}))},'Mark Rented'):h(Group,null,h('button',{className:'btn btn-primary',onClick:()=>this.deal('complete',JSON.stringify({completionType:'sold'}))},'Mark Sold'),h('button',{className:'btn btn-primary',onClick:()=>this.deal('complete',JSON.stringify({completionType:'traded'}))},'Mark Traded'))):null
          )
        )
      ):null;
      const messages=h('div',{className:'conversation-thread'},d.messages.map(m=>h('div',{key:m.id,className:`message-bubble ${m.sender_id===d.currentUserId?'message-bubble-mine':'message-bubble-theirs'}`},h('strong',null,m.sender_id===d.currentUserId?'You':d.otherUser.full_name),h('p',null,m.message),h('small',{className:'muted'},fmtTime(m.created_at)))));
      const rating=(d.latestCompletedDeal&&!d.myRating&&!sellerView&&Number(d.currentUserId)===Number(d.latestCompletedDeal.buyer_id))?h('div',{className:'deal-box success top-gap'},
        h('h3',null,'Rate this product'),
        h('form',{className:'form',onSubmit:async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api(`/api/deals/${d.latestCompletedDeal.id}/rating`,{method:'POST',body:JSON.stringify({rating:Number(f.get('rating')),comment:f.get('comment')})});await this.load()}catch(err){this.setState({error:err.message})}}},
          h('select',{'aria-label':'Star rating',name:'rating',defaultValue:'5'},[1,2,3,4,5].map(n=>h('option',{key:n,value:n},`${n}/5`))),
          h('textarea',{'aria-label':'Product feedback',name:'comment',rows:3,placeholder:'Optional product feedback'}),
          h('button',{className:'btn btn-primary'},'Submit Product Rating')
        )
      ):null;
      return h(Page,null,
        h('div',{className:'conversation-page'},
          h('div',{className:'page-heading'},h('div',null,h('span',{className:'badge'},'Conversation'),h('h1',null,`About ${d.listing.item_name}`),h('p',{className:'muted'},sellerView?`Reply to ${d.otherUser.full_name}`:`Reply to ${d.listing.seller_name}`)),h('button',{className:'btn btn-outline',onClick:()=>this.props.app.navigate('/browse')},'Browse')),
          h(Notice,{message:this.state.error}),
          dealControls,
          messages,
          h('form',{className:'form top-gap',onSubmit:e=>this.send(e)},h('textarea',{'aria-label':'Reply message',rows:4,value:this.state.reply,onChange:e=>this.setState({reply:e.target.value}),placeholder:sellerView?`Reply to ${d.otherUser.full_name}`:`Reply to ${d.listing.seller_name}`,required:true}),h('button',{className:'btn btn-primary',disabled:this.state.busy},this.state.busy?'Sending…':'Send Reply')),
          rating
        )
      );
    }

  }

  class Notifications extends Component{
    constructor(p){super(p);this.state={items:[],error:''}}
    componentDidMount(){this.load()}
    async load(){try{const d=await api('/api/notifications');this.setState({items:d.notifications})}catch(e){this.setState({error:e.message})}}
    async readAll(){await api('/api/notifications/read-all',{method:'POST',body:'{}'});await this.load();await this.props.app.refreshUnread()}
    async read(id){await api('/api/notifications/'+id+'/read',{method:'POST',body:'{}'});await this.load();await this.props.app.refreshUnread()}
    render(){
      if(!this.props.user)return h(LoginRedirect,{app:this.props.app});
      const openNotification=async n=>{
        await this.read(n.id);
        if(!n.link)return;
        const cleaned=n.link.replace('.html','');
        const q=n.link.includes('?')?n.link.split('?')[1]:'';
        if(cleaned.indexOf('messages')===0)this.props.app.navigate('/messages'+(q?'?'+q:''));
        else if(cleaned.indexOf('contact')===0)this.props.app.navigate('/contact'+(q?'?'+q:''));
        else if(cleaned.indexOf('admin')===0)this.props.app.navigate('/admin'+(q?'?'+q:''));
        else if(cleaned.indexOf('trade')===0)this.props.app.navigate('/trade'+(q?'?'+q:''));
      };
      const rows=this.state.items.map(n=>h('div',{className:'card message-card',key:n.id},
        h('h3',null,n.title),
        h('p',{className:'muted'},n.body),
        h('div',{className:'actions'},
          h('button',{className:'btn btn-outline',onClick:()=>openNotification(n)},'Open'),
          h('small',{className:'muted'},fmtTime(n.created_at))
        )
      ));
      return h(Page,null,
        h('div',{className:'page-heading'},h('div',null,h('span',{className:'badge'},'Notifications'),h('h1',null,'Notifications')),h('button',{className:'btn btn-outline',onClick:()=>this.readAll()},'Mark all read')),
        h(Notice,{message:this.state.error}),
        h('div',{className:'messages-list'},rows.length?rows:h('div',{className:'card'},'No notifications.'))
      );
    }

  }

  class Favorites extends Component{
    constructor(p){super(p);this.state={items:[],loading:true,error:''}}
    componentDidMount(){this.load()}
    async load(){try{const d=await api('/api/favorites');this.setState({items:d.favorites,loading:false,error:''})}catch(e){this.setState({error:e.message,loading:false})}}
    render(){
      if(!this.props.user)return h(LoginRedirect,{app:this.props.app});
      return h(Page,null,
        h('div',{className:'page-heading'},h('div',null,h('span',{className:'badge'},'Saved'),h('h1',null,'Saved Items'))),
        h(Notice,{message:this.state.error}),
        this.state.loading?h('div',{className:'card'},'Loading saved items…'):(this.state.items.length?h('div',{className:'item-grid'},this.state.items.map(i=>h('article',{className:'card item-card',key:i.id},
          h('div',{className:'item-image'},i.image_data?h('img',{className:'product-image',src:i.image_data,alt:i.item_name}):h('div',{className:'item-image-placeholder'},i.category)),
          h('div',{className:'item-content'},
            h('h3',null,i.item_name),h('p',{className:'price'},displayPrice(i)),h('div',{className:'tags'},h('span',{className:`tag ${i.listing_type==='Rent'?'rent-tag':''}`},i.listing_type||'Item'),i.listing_type==='Rent'&&i.security_deposit?h('span',{className:'tag deposit-tag'},`Deposit: ${i.security_deposit}`):null),h('p',{className:'muted small'},`${i.available_quantity}/${i.quantity} available`),
            h('div',{className:'card-actions'},
              h('button',{className:'btn btn-primary',onClick:()=>this.props.app.navigate('/contact?id='+i.id)},'Open'),
              h('button',{className:'btn btn-danger',onClick:async()=>{try{await api('/api/favorites/'+i.id,{method:'DELETE',body:'{}'});await this.load()}catch(e){this.setState({error:e.message})}}},'Remove')
            )
          )
        ))):h('div',{className:'card'},h('p',{className:'muted'},'No saved items yet. Tap Save on any listing to bookmark it here.')))
      );
    }

  }

  class Profile extends Component{
    constructor(p){super(p);this.state={d:null,a:null,period:'month',error:'',success:'',completeQty:{}}}
    componentDidMount(){this.load();this.analytics('month')}
    async load(){try{this.setState({d:await api('/api/profile')})}catch(e){this.setState({error:e.message})}}
    async analytics(period){try{this.setState({period,a:await api('/api/analytics?period='+period)})}catch(e){this.setState({error:e.message})}}
    async remove(id,activeCount){const msg=activeCount>0?`Remove this listing? This will automatically cancel ${activeCount} active buyer reservation${activeCount===1?'':'s'} and notify the buyer(s).`:'Remove this listing?';if(!confirm(msg))return;try{await api('/api/listings/'+id,{method:'DELETE'});await this.load()}catch(e){this.setState({error:e.message})}}
    async completeListing(l,type){const max=Number(l.available_quantity||0);const chosen=Math.max(1,Math.min(max,Math.floor(Number(this.state.completeQty[l.id]||1))));if(!confirm(`Mark ${chosen} unit${chosen===1?'':'s'} of ${l.item_name} as ${type}?`))return;try{const res=await api('/api/listings/'+l.id+'/complete',{method:'POST',body:JSON.stringify({completionType:type,quantity:chosen})});this.setState({success:res.message,error:'',completeQty:Object.assign({},this.state.completeQty,{[l.id]:1})});await this.load()}catch(e){this.setState({error:e.message,success:''})}}
    donut(){const rows=(this.state.a&&this.state.a.itemBreakdown)||[];if(!rows.length)return h('div',{className:'donut-empty'},'No cash purchases found in this period.');const total=rows.reduce((sum,x)=>sum+Number(x.amount||0),0)||1;let cursor=0;const stops=rows.map((x,i)=>{const start=cursor;cursor+=Number(x.amount||0)/total*100;return `var(--donut-${Math.min(i+1,6)}) ${start}% ${cursor}%`}).join(',');return h('div',{className:'donut-layout'},h('div',{className:'donut-ring',style:{'--donut-stops':stops}},h('span',null,money(total),h('small',null,'total spent'))),h('div',{className:'donut-list'},rows.map((x,i)=>h('div',{className:'donut-row',key:x.item},h('span',{className:'legend-dot',style:{background:`var(--donut-${Math.min(i+1,6)})`}}),h('span',null,x.item),h('strong',null,`${Math.round(Number(x.amount||0)/total*100)}%`))))) }
    chart(){const b=this.state.a&&this.state.a.breakdown||[];if(!b.length)return h('div',{className:'cashflow-plot'},h('div',{className:'donut-empty'},'No purchase spending recorded for this period.'));const max=Math.max.apply(null,b.map(x=>Number(x.amount||0)))||1;const pts=b.map((x,i)=>[60+i*(780/Math.max(1,b.length-1)),260-(Number(x.amount||0)/max)*190]);const path=pts.map((p,i)=>(i?'L':'M')+p[0]+' '+p[1]).join(' ');return h('div',{className:'cashflow-plot'},h('svg',{viewBox:'0 0 900 300',preserveAspectRatio:'none'},h('g',{className:'flow-grid'},[1,2,3,4].map(i=>h('line',{key:i,x1:40,x2:870,y1:40+i*50,y2:40+i*50}))),h('path',{d:path,className:'flow-line'}),h('g',{className:'flow-runner-forward'},h('path',{d:path})),pts.map((p,i)=>h('circle',{key:i,className:'flow-point',cx:p[0],cy:p[1],r:6}))),h('div',{className:'flow-legend'},h('span',{className:'small muted'},'Spending flow →'),h('span',{className:'live-pill'},'LIVE')))}
    render(){
      if(!this.props.user)return h(LoginRedirect,{app:this.props.app});
      if(!this.state.d)return h(Page,null,h('div',{className:'card'},'Loading profile…'));
      const d=this.state.d;
      const listingCards=d.listings.map(l=>{const activeDeals=(d.deals||[]).filter(x=>Number(x.listing_id)===Number(l.id));return h('div',{className:'card listing-management-card',key:l.id},
        h('div',{className:'listing-card-top'},h('strong',null,l.item_name),h('span',{className:`status-badge ${l.status}`},l.status)),
        h('div',{className:'listing-thumb'},l.image_data?h('img',{className:'product-image',src:l.image_data,alt:l.item_name}):h('div',{className:'item-image-placeholder'},l.category)),
        h('p',{className:'price'},displayPrice(l)),
        h('p',{className:'muted small'},`${l.category} · ${l.listing_type} · ${l.location}`),
        h('p',{className:'muted small'},`${l.available_quantity}/${l.quantity} available`),
        h('p',{className:'muted small'},l.description),
        Number(l.product_rating_count||0)>0?h('p',{className:'muted small product-rating'},`${stars(l.product_rating)} ${Number(l.product_rating).toFixed(1)} (${l.product_rating_count})`):null,
        activeDeals.length?h('div',{className:'deal-request-list'},h('strong',null,'Active deal requests'),activeDeals.map(deal=>h('div',{className:'deal-request-row',key:deal.id},h('span',null,h('strong',null,deal.buyer_name),` · ${deal.quantity} unit${Number(deal.quantity)===1?'':'s'} · `,h('span',{className:`status-badge ${deal.status}`},deal.status)),h('button',{className:'btn btn-outline',onClick:()=>this.props.app.navigate(`/messages?listingId=${l.id}&userId=${deal.buyer_id}`)},'Manage Deal')))):null,
        l.status!=='completed'&&l.status!=='removed'?h('div',{className:'listing-manage-controls'},
          h('div',{className:'card-actions'},
            h('button',{className:'btn btn-outline',onClick:()=>this.props.app.navigate('/trade?edit='+l.id)},'Edit'),
            h('button',{className:'btn btn-danger',onClick:()=>this.remove(l.id,activeDeals.length)},'Remove')
          ),
          Number(l.available_quantity)>0?h('div',{className:'partial-complete-row'},
            h('label',{htmlFor:'qty-'+l.id,className:'small muted'},'Qty to mark:'),
            h('input',{id:'qty-'+l.id,className:'qty-input',type:'number',min:1,max:Number(l.available_quantity),value:this.state.completeQty[l.id]||1,onChange:e=>this.setState({completeQty:Object.assign({},this.state.completeQty,{[l.id]:e.target.value})})}),
            l.listing_type==='Rent'?h('button',{className:'btn btn-primary',onClick:()=>this.completeListing(l,'rented')},'Mark Rented'):h(Group,null,
              h('button',{className:'btn btn-primary',onClick:()=>this.completeListing(l,'sold')},'Mark Sold'),
              h('button',{className:'btn btn-outline',onClick:()=>this.completeListing(l,'traded')},'Mark Traded')
            )
          ):null
        ):null
      )});
      const analysis=this.state.a?h(Group,null,
        h('div',{className:'analytics-summary'},
          h('div',{className:'card'},h('h3',null,'Purchases'),h('div',{className:'big-stat'},this.state.a.purchases)),
          h('div',{className:'card'},h('h3',null,'Total Spent'),h('div',{className:'big-stat'},money(this.state.a.totalSpent))),
          h('div',{className:'card'},h('h3',null,'Sales Revenue'),h('div',{className:'big-stat'},money(this.state.a.totalSales)))
        ),
        h('div',{className:'top-gap'},
          h('div',{className:'card'},h('h3',null,'Where Your Money Goes'),this.donut())
        ),
        h('div',{className:'card top-gap'},h('div',{className:'cashflow-card-title'},h('h3',null,'Recent Transactions'),h('span',{className:'muted small'},'Completed deals')),h('div',{className:'messages-list'},(d.transactions||[]).filter(t=>t.status==='completed').length?(d.transactions||[]).filter(t=>t.status==='completed').slice(0,8).map(t=>{const otherId=Number(t.buyer_id)===Number(d.user.id)?t.seller_id:t.buyer_id;return h('div',{className:'cashflow-transaction',key:t.id},h('div',{className:'tx-left'},h('div',{className:'tx-thumb'},t.image_data?h('img',{src:t.image_data,alt:t.item_name}):h('span',{className:'muted small'},(t.category||'Item').slice(0,4))),h('div',null,h('strong',null,t.item_name),h('span',{className:'muted small'},Number(t.buyer_id)===Number(d.user.id)?`Bought from ${t.seller_name||'seller'} · Qty ${t.quantity}`:`Sold to ${t.buyer_name||'buyer'} · Qty ${t.quantity}`))),h('div',{className:'tx-right'},h('div',{className:'transaction-amount'},Number(t.buyer_id)===Number(d.user.id)?`-${money(Number(String(t.price_at_deal||'').replace(/[^0-9.]/g,''))*Number(t.quantity||1))}`:`+${money(Number(String(t.price_at_deal||'').replace(/[^0-9.]/g,''))*Number(t.quantity||1))}`),h('button',{className:'btn btn-outline btn-sm',onClick:()=>this.props.app.navigate(`/messages?listingId=${t.listing_id}&userId=${otherId}`)},'Open Conversation')))}):h('p',{className:'muted small'},'No completed transactions yet.'))),
        h('section',{className:'top-gap'},h('div',{className:'page-heading'},h('div',null,h('h2',null,'Saved Items'),h('p',{className:'muted'},'Products you bookmarked for later.'))),h('div',{className:'card-grid two-col'},(d.favorites||[]).length?(d.favorites||[]).map(f=>h('div',{className:'card',key:f.id},h('div',{className:'listing-thumb'},f.image_data?h('img',{className:'product-image',src:f.image_data,alt:f.item_name}):h('div',{className:'item-image-placeholder'},f.category)),h('h3',null,f.item_name),h('p',{className:'price'},f.price),h('p',{className:'muted small'},`${f.available_quantity}/${f.quantity} available`),h('button',{className:'btn btn-outline',onClick:()=>this.props.app.navigate('/contact?id='+f.id)},'Open Product'))):(h('div',{className:'card'},h('p',{className:'muted'},'No saved items.'))))),
        h('section',{className:'top-gap'},h('div',{className:'page-heading'},h('div',null,h('h2',null,'Transactions'),h('p',{className:'muted'},'Completed buying and selling records.'))),h('div',{className:'card-grid two-col'},(d.transactions||[]).length?(d.transactions||[]).map(t=>h('div',{className:'card tx-card',key:t.id},h('div',{className:'tx-card-row'},h('div',{className:'tx-thumb'},t.image_data?h('img',{src:t.image_data,alt:t.item_name}):h('span',{className:'muted small'},(t.category||'Item').slice(0,4))),h('div',{style:{flex:1,minWidth:0}},h('span',{className:`status-badge ${t.status}`},t.status),h('h3',null,t.item_name),h('p',{className:'price'},t.price_at_deal||t.price),h('p',{className:'muted small'},`Quantity: ${t.quantity}`),h('p',{className:'muted small'},Number(d.user.id)===Number(t.buyer_id)?`You bought from ${t.seller_name||'seller'}`:`You sold to ${t.buyer_name||'buyer'}`,t.completion_type?` · Completed as ${t.completion_type}`:' · Deal not completed yet.'),h('div',{className:'actions',style:{marginTop:'10px'}},h('button',{className:'btn btn-outline btn-sm',onClick:()=>this.props.app.navigate(`/messages?listingId=${t.listing_id}&userId=${Number(t.buyer_id)===Number(d.user.id)?t.seller_id:t.buyer_id}`)},'Open Conversation')))))):(h('div',{className:'card'},h('p',{className:'muted'},'No transactions yet.')))) )
      ):null;
      const history=d.history.slice(0,12).map(x=>h('div',{className:'card',key:x.id},h('strong',null,x.action),h('p',{className:'muted small'},x.details),h('small',{className:'muted'},fmtTime(x.created_at))));
      return h(Page,null,
        h('div',{className:'profile-header'},h('div',{className:'avatar'},d.user.full_name.charAt(0)),h('div',null,h('h1',null,d.user.full_name),h('p',{className:'muted'},`Student ID: ${d.user.student_id} · ${d.user.email}`))),
        d.user.account_status==='warned'?h('div',{className:'notice strong-warning',role:'alert'},`⚠️ Account Warning (${d.user.warning_count||1}): ${d.user.ban_reason||'Please follow Trade Buddy campus guidelines.'}`):null,
        h(Notice,{message:this.state.success,type:'success'}),
        h(Notice,{message:this.state.error}),
        h('div',{className:'card-grid three-col'},
          h('div',{className:'card'},h('h3',null,'Listings'),h('div',{className:'big-stat'},d.stats.total_listings||0)),
          h('div',{className:'card'},h('h3',null,'Completed'),h('div',{className:'big-stat'},d.stats.completed_listings||0)),
          h('div',{className:'card'},h('h3',null,'Saved'),h('div',{className:'big-stat'},d.stats.saved_items||0))
        ),
        h('section',{className:'top-gap'},h('div',{className:'page-heading'},h('div',null,h('h2',null,'My Listings'),h('p',{className:'muted'},'Edit or remove your own products.'))),h('div',{className:'card-grid two-col'},listingCards)),
        h('section',{className:'top-gap'},
          h('div',{className:'page-heading'},h('div',null,h('h2',null,'Spending Analysis'),h('p',{className:'muted'},'Cash purchases only; trade-only deals stay in transaction history.')),h('div',{className:'actions'},['week','month','year'].map(x=>h('button',{key:x,className:`btn ${this.state.period===x?'btn-primary':'btn-outline'}`,onClick:()=>this.analytics(x)},x.charAt(0).toUpperCase()+x.slice(1))))),
          analysis
        ),
        h('section',{className:'top-gap'},h('div',{className:'page-heading'},h('h2',null,'Recent Conversations'),h('button',{className:'btn btn-outline',onClick:()=>this.props.app.navigate('/messages')},'All Messages')),h('div',{className:'messages-list'},(()=>{const groups={};(d.messages||[]).forEach(m=>{const other=Number(m.sender_id)===Number(d.user.id)?m.receiver_id:m.sender_id;const k=m.listing_id+'|'+other;if(!groups[k])groups[k]={...m,other_id:other,other_name:Number(m.sender_id)===Number(d.user.id)?m.receiver_name:m.sender_name};});const list=Object.values(groups);return list.length?list.slice(0,8).map(c=>h('div',{className:'card convo-history-row',key:c.id},h('div',null,h('strong',null,c.item_name),h('p',{className:'muted small'},`${c.other_name||'Student'}: ${c.message}`),h('small',{className:'muted'},fmtTime(c.created_at))),h('button',{className:'btn btn-primary btn-sm',onClick:()=>this.props.app.navigate(`/messages?listingId=${c.listing_id}&userId=${c.other_id}`)},'Open Conversation'))):h('div',{className:'card'},h('p',{className:'muted small'},'No conversations yet.'))})())),
        h('section',{className:'top-gap'},h('div',{className:'page-heading'},h('h2',null,'Account History')),h('div',{className:'messages-list'},history))
      );
    }

  }

  class Recommendations extends Component{
    constructor(p){super(p);this.state={mode:'trending',items:[],history:false,error:''}}
    componentDidMount(){this.load()}
    async load(){try{const d=await api('/api/recommendations?mode='+this.state.mode);this.setState({items:d.items,history:d.hasPurchaseHistory})}catch(e){this.setState({error:e.message})}}
    render(){return h(Page,null,h('div',{className:'page-heading'},h('div',null,h('span',{className:'badge'},'Discover'),h('h1',null,'Trending & Recommended'),h('p',{className:'muted'},this.state.history?'Recommendations use your completed purchases.':'Complete a purchase to personalize recommendations.')),h('div',{className:'actions'},h('button',{className:`btn ${this.state.mode==='trending'?'btn-primary':'btn-outline'}`,onClick:()=>{this.setState({mode:'trending'},this.load)}},'Trending'),h('button',{className:`btn ${this.state.mode==='recommended'?'btn-primary':'btn-outline'}`,onClick:()=>{this.setState({mode:'recommended'},this.load)}},'Recommended'))),h(Notice,{message:this.state.error}),h('div',{className:'item-grid'},this.state.items.map(i=>h('article',{className:'card item-card',key:i.id},h('div',{className:'item-image'},i.image_data?h('img',{className:'product-image',src:i.image_data,alt:i.item_name}):h('div',{className:'item-image-placeholder'},i.category)),h('div',{className:'item-content'},h('span',{className:`status-badge ${this.state.mode}`},this.state.mode),h('h3',null,i.item_name),h('p',{className:'price'},i.price),h('p',{className:'muted small'},i.reason),h('button',{className:'btn btn-primary',onClick:()=>this.props.app.navigate('/contact?id='+i.id)},'View & Contact'))))))}
  }

  class Settings extends Component{
    constructor(p){super(p);const u=p.user||{};this.state={profile:{fullName:u.full_name||'',studentId:u.student_id||'',email:u.email||''},currentPassword:'',newPassword:'',message:'',messageType:'error'}}
    async save(e){e.preventDefault();try{await api('/api/me',{method:'PATCH',body:JSON.stringify(this.state.profile)});await this.props.app.refreshMe();this.setState({message:'Profile updated successfully.',messageType:'success'})}catch(e){this.setState({message:e.message,messageType:'error'})}}
    async password(e){e.preventDefault();try{await api('/api/change-password',{method:'POST',body:JSON.stringify({currentPassword:this.state.currentPassword,newPassword:this.state.newPassword})});this.setState({message:'Password changed successfully.',messageType:'success',currentPassword:'',newPassword:''})}catch(e){this.setState({message:e.message,messageType:'error'})}}
    render(){if(!this.props.user)return h(LoginRedirect,{app:this.props.app});return h(Page,null,h('div',{className:'page-heading'},h('div',null,h('span',{className:'badge'},'Account'),h('h1',null,'Settings'))),h(Notice,{message:this.state.message,type:this.state.messageType}),h('div',{className:'card-grid two-col'},h('div',{className:'form-card'},h('h2',null,'Profile'),h('form',{className:'form',onSubmit:e=>this.save(e)},h('div',{className:'form-group'},h('label',{htmlFor:'set-name'},'Full name'),h('input',{id:'set-name',autoComplete:'name',value:this.state.profile.fullName,onChange:e=>this.setState({profile:Object.assign({},this.state.profile,{fullName:e.target.value})}),required:true})),h('div',{className:'form-group'},h('label',{htmlFor:'set-sid'},'Student ID'),h('input',{id:'set-sid',value:this.state.profile.studentId,onChange:e=>this.setState({profile:Object.assign({},this.state.profile,{studentId:e.target.value})}),required:true})),h('div',{className:'form-group'},h('label',{htmlFor:'set-email'},'Email'),h('input',{id:'set-email',type:'email',autoComplete:'email',value:this.state.profile.email,onChange:e=>this.setState({profile:Object.assign({},this.state.profile,{email:e.target.value})}),required:true})),h('button',{className:'btn btn-primary'},'Save Profile'))),h('div',{className:'form-card'},h('h2',null,'Change Password'),h('form',{className:'form',onSubmit:e=>this.password(e)},h('div',{className:'form-group'},h('label',{htmlFor:'set-cur-pw'},'Current password'),h('input',{id:'set-cur-pw',type:'password',autoComplete:'current-password',value:this.state.currentPassword,onChange:e=>this.setState({currentPassword:e.target.value}),required:true})),h('div',{className:'form-group'},h('label',{htmlFor:'set-new-pw'},'New password'),h('input',{id:'set-new-pw',type:'password',autoComplete:'new-password',minLength:6,value:this.state.newPassword,onChange:e=>this.setState({newPassword:e.target.value}),required:true})),h('button',{className:'btn btn-primary'},'Change Password'))))) }
  }

  class Admin extends Component{
    constructor(p){super(p);this.state={tab:'overview',summary:null,reports:[],users:[],listings:[],logs:[],error:'',success:'',userSearch:'',userFilter:'all',listingSearch:'',modTarget:null,modAction:'warn',modReason:'',modDays:7}}
    componentDidMount(){this.load()}
    async load(){
      try{
        const [s,r,u,l,a]=await Promise.all([api('/api/admin/summary'),api('/api/admin/reports'),api('/api/admin/users'),api('/api/admin/listings'),api('/api/admin/audit')]);
        this.setState({summary:s,reports:r.reports||[],users:u.users||[],listings:l.listings||[],logs:a.logs||[],error:''});
      }catch(e){this.setState({error:e.message})}
    }
    async updateReport(id,status){try{await api('/api/admin/reports/'+id,{method:'POST',body:JSON.stringify({status})});this.setState({success:`Report marked ${status}.`,error:''});await this.load()}catch(e){this.setState({error:e.message,success:''})}}
    async removeListing(listingId){if(!confirm('Remove this listing and cancel any active buyer deals?'))return;try{await api('/api/admin/listings/'+listingId+'/remove',{method:'POST',body:'{}'});this.setState({success:'Listing removed.',error:''});await this.load()}catch(e){this.setState({error:e.message,success:''})}}
    openMod(user,action){this.setState({modTarget:user,modAction:action,modReason:'',modDays:7,error:'',success:''})}
    async submitMod(e){
      e.preventDefault();
      const t=this.state.modTarget;if(!t)return;
      try{
        const res=await api('/api/admin/users/'+t.id+'/moderate',{method:'POST',body:JSON.stringify({action:this.state.modAction,reason:this.state.modReason||'Policy violation',days:Number(this.state.modDays||7)})});
        this.setState({modTarget:null,success:res.message,error:''});
        await this.load();
      }catch(err){this.setState({error:err.message,success:''})}
    }
    renderModModal(){
      const t=this.state.modTarget;if(!t)return null;
      const titles={warn:'Issue Warning',suspend:'Suspend Account',ban:'Ban Account',restore:'Restore Account'};
      return h('div',{className:'admin-mod-card card top-gap',role:'dialog','aria-label':titles[this.state.modAction]},
        h('div',{className:'listing-card-top'},h('h3',null,`${titles[this.state.modAction]}: ${t.full_name}`),h('button',{type:'button',className:'btn btn-outline',onClick:()=>this.setState({modTarget:null})},'Close')),
        h('p',{className:'muted small'},`${t.student_id} · ${t.email} · Current status: ${t.account_status||'active'}`),
        h('form',{className:'form top-gap',onSubmit:e=>this.submitMod(e)},
          this.state.modAction==='suspend'?h('div',{className:'form-group'},h('label',{htmlFor:'mod-days'},'Suspension duration (days)'),h('input',{id:'mod-days',type:'number',min:1,max:365,value:this.state.modDays,onChange:e=>this.setState({modDays:e.target.value}),required:true})):null,
          this.state.modAction!=='restore'?h('div',{className:'form-group'},h('label',{htmlFor:'mod-reason'},'Reason (shown to student)'),h('textarea',{id:'mod-reason',rows:3,value:this.state.modReason,onChange:e=>this.setState({modReason:e.target.value}),placeholder:'Explain the policy violation or warning clearly…',required:true})):h('p',{className:'muted small'},'This will restore the student account to active status and allow login again.'),
          h('div',{className:'actions'},h('button',{type:'submit',className:`btn ${this.state.modAction==='ban'?'btn-danger':'btn-primary'}`},`Confirm ${titles[this.state.modAction]}`),h('button',{type:'button',className:'btn btn-outline',onClick:()=>this.setState({modTarget:null})},'Cancel'))
        )
      );
    }
    render(){
      if(!this.props.user)return h(LoginRedirect,{app:this.props.app});
      if(this.props.user.role!=='admin')return h(Page,null,h('div',{className:'card'},'Admin access required.'));
      const sum=this.state.summary||{};
      const tab=this.state.tab;
      const openReports=this.state.reports.filter(r=>r.status==='open');
      const filteredUsers=this.state.users.filter(u=>{
        const q=this.state.userSearch.trim().toLowerCase();
        const matchQ=!q||u.full_name.toLowerCase().includes(q)||u.student_id.toLowerCase().includes(q)||u.email.toLowerCase().includes(q);
        const st=u.account_status||'active';
        const matchF=this.state.userFilter==='all'||st===this.state.userFilter;
        return matchQ&&matchF;
      });
      const filteredListings=this.state.listings.filter(l=>{
        const q=this.state.listingSearch.trim().toLowerCase();
        return !q||l.item_name.toLowerCase().includes(q)||l.seller_name.toLowerCase().includes(q)||l.category.toLowerCase().includes(q);
      });
      const tabs=[['overview','Overview'],['reports',`Reports (${openReports.length})`],['users',`Users (${this.state.users.length})`],['listings',`Listings (${this.state.listings.length})`],['audit','Activity Log']];
      return h(Page,null,
        h('div',{className:'admin-hero'},
          h('div',null,h('span',{className:'badge'},'Campus Moderation'),h('h1',null,'Admin Control Center'),h('p',{className:'muted'},'Review student reports, issue warnings, suspend or ban accounts, and keep Trade Buddy safe.')),
          h('button',{className:'btn btn-outline',onClick:()=>this.load()},'Refresh Data')
        ),
        h(Notice,{message:this.state.success,type:'success'}),
        h(Notice,{message:this.state.error,type:'error'}),
        h('div',{className:'toggle-tabs admin-tabs',role:'tablist','aria-label':'Admin sections'},tabs.map(([id,lbl])=>h('button',{key:id,role:'tab','aria-selected':tab===id,className:`tab-btn ${tab===id?'active':''}`,onClick:()=>this.setState({tab:id})},lbl))),
        this.renderModModal(),
        tab==='overview'?h(Group,null,
          h('div',{className:'admin-kpi-grid'},
            h('div',{className:'card kpi-card'},h('span',{className:'muted small'},'Total Students'),h('div',{className:'big-stat'},sum.users||0)),
            h('div',{className:'card kpi-card'},h('span',{className:'muted small'},'Active Listings'),h('div',{className:'big-stat'},sum.listings||0)),
            h('div',{className:'card kpi-card'},h('span',{className:'muted small'},'Rental Listings'),h('div',{className:'big-stat'},sum.rentals||0)),
            h('div',{className:'card kpi-card kpi-alert'},h('span',{className:'muted small'},'Open Reports'),h('div',{className:'big-stat'},sum.openReports||0)),
            h('div',{className:'card kpi-card'},h('span',{className:'muted small'},'Warned Users'),h('div',{className:'big-stat'},sum.warned||0)),
            h('div',{className:'card kpi-card kpi-danger'},h('span',{className:'muted small'},'Suspended / Banned'),h('div',{className:'big-stat'},sum.restricted||0))
          ),
          h('section',{className:'top-gap'},
            h('div',{className:'page-heading'},h('h2',null,'Needs Attention (Open Reports)'),h('button',{className:'btn btn-outline',onClick:()=>this.setState({tab:'reports'})},'View All Reports')),
            h('div',{className:'messages-list'},openReports.length?openReports.slice(0,4).map(r=>h('div',{className:'card report-card',key:r.id},
              h('div',{className:'listing-card-top'},h('strong',null,r.reason),h('span',{className:`status-badge ${r.status}`},r.status)),
              h('p',{className:'muted small'},`Reporter: ${r.reporter_name||'Unknown'}${r.item_name?` · Listing: ${r.item_name}`:''}${r.reported_user_name?` · Reported: ${r.reported_user_name}`:''}`),
              h('p',{className:'muted'},r.details||'No details provided.'),
              h('div',{className:'actions'},
                h('button',{className:'btn btn-primary',onClick:()=>this.updateReport(r.id,'resolved')},'Resolve'),
                h('button',{className:'btn btn-outline',onClick:()=>this.updateReport(r.id,'dismissed')},'Dismiss'),
                r.listing_id?h('button',{className:'btn btn-danger',onClick:()=>this.removeListing(r.listing_id)},'Remove Listing'):null
              )
            )):h('div',{className:'card'},h('p',{className:'muted'},'All clear! No open reports right now.')))
          )
        ):null,
        tab==='reports'?h('section',{className:'top-gap'},
          h('div',{className:'messages-list'},this.state.reports.length?this.state.reports.map(r=>{
            const reportedUser=r.reported_user_id?this.state.users.find(u=>Number(u.id)===Number(r.reported_user_id)):null;
            return h('div',{className:'card report-card',key:r.id},
              h('div',{className:'listing-card-top'},h('strong',null,r.reason),h('span',{className:`status-badge ${r.status}`},r.status)),
              h('p',{className:'muted small'},`Reporter: ${r.reporter_name||'Unknown'}${r.item_name?` · Listing: ${r.item_name}`:''}${r.reported_user_name?` · Reported user: ${r.reported_user_name}`:''} · ${fmtTime(r.created_at)}`),
              h('p',{className:'muted'},r.details||'No extra details provided.'),
              h('div',{className:'actions'},
                r.status==='open'?h('button',{className:'btn btn-primary',onClick:()=>this.updateReport(r.id,'resolved')},'Resolve'):null,
                r.status==='open'?h('button',{className:'btn btn-outline',onClick:()=>this.updateReport(r.id,'dismissed')},'Dismiss'):null,
                r.listing_id?h('button',{className:'btn btn-outline',onClick:()=>this.props.app.navigate('/contact?id='+r.listing_id)},'View Item'):null,
                r.listing_id?h('button',{className:'btn btn-danger',onClick:()=>this.removeListing(r.listing_id)},'Remove Listing'):null,
                reportedUser&&reportedUser.role!=='admin'?h('button',{className:'btn btn-outline',onClick:()=>this.openMod(reportedUser,'warn')},'Warn User'):null,
                reportedUser&&reportedUser.role!=='admin'?h('button',{className:'btn btn-danger',onClick:()=>this.openMod(reportedUser,'suspend')},'Suspend'):null,
                reportedUser&&reportedUser.role!=='admin'?h('button',{className:'btn btn-danger',onClick:()=>this.openMod(reportedUser,'ban')},'Ban'):null
              )
            );
          }):h('div',{className:'card'},h('p',{className:'muted'},'No reports submitted.')))
        ):null,
        tab==='users'?h('section',{className:'top-gap'},
          h('div',{className:'admin-toolbar'},
            h('input',{'aria-label':'Search users',placeholder:'Search name, student ID, or email…',value:this.state.userSearch,onChange:e=>this.setState({userSearch:e.target.value})}),
            h('select',{'aria-label':'Filter user status',value:this.state.userFilter,onChange:e=>this.setState({userFilter:e.target.value})},
              h('option',{value:'all'},'All statuses'),
              h('option',{value:'active'},'Active'),
              h('option',{value:'warned'},'Warned'),
              h('option',{value:'suspended'},'Suspended'),
              h('option',{value:'banned'},'Banned')
            )
          ),
          h('div',{className:'table-wrap top-gap'},h('table',null,
            h('thead',null,h('tr',null,h('th',{scope:'col'},'Student'),h('th',{scope:'col'},'Student ID'),h('th',{scope:'col'},'Email'),h('th',{scope:'col'},'Status'),h('th',{scope:'col'},'Warnings'),h('th',{scope:'col'},'Actions'))),
            h('tbody',null,filteredUsers.map(u=>{
              const st=u.account_status||'active';
              return h('tr',{key:u.id},
                h('td',null,h('a',{className:'seller-link',href:'/user?id='+u.id,onClick:e=>{e.preventDefault();this.props.app.navigate('/user?id='+u.id)}},h('strong',null,u.full_name))),
                h('td',null,u.student_id),
                h('td',null,u.email),
                h('td',null,h('span',{className:`status-badge ${st}`},st)),
                h('td',null,u.warning_count||0),
                h('td',null,u.role==='admin'?h('span',{className:'muted small'},'Protected'):h('div',{className:'table-actions'},
                  h('button',{className:'btn btn-outline btn-sm',onClick:()=>this.openMod(u,'warn')},'Warn'),
                  st!=='banned'?h('button',{className:'btn btn-outline btn-sm',onClick:()=>this.openMod(u,'suspend')},'Suspend'):null,
                  st!=='banned'?h('button',{className:'btn btn-danger btn-sm',onClick:()=>this.openMod(u,'ban')},'Ban'):null,
                  st!=='active'?h('button',{className:'btn btn-primary btn-sm',onClick:()=>this.openMod(u,'restore')},'Restore'):null
                ))
              );
            }))
          ))
        ):null,
        tab==='listings'?h('section',{className:'top-gap'},
          h('div',{className:'admin-toolbar'},h('input',{'aria-label':'Search listings',placeholder:'Search item, seller, or category…',value:this.state.listingSearch,onChange:e=>this.setState({listingSearch:e.target.value})})),
          h('div',{className:'table-wrap top-gap'},h('table',null,
            h('thead',null,h('tr',null,h('th',{scope:'col'},'Item'),h('th',{scope:'col'},'Seller'),h('th',{scope:'col'},'Type'),h('th',{scope:'col'},'Price'),h('th',{scope:'col'},'Qty'),h('th',{scope:'col'},'Status'),h('th',{scope:'col'},'Action'))),
            h('tbody',null,filteredListings.map(l=>h('tr',{key:l.id},
              h('td',null,h('strong',null,l.item_name)),
              h('td',null,l.seller_name),
              h('td',null,l.listing_type),
              h('td',null,displayPrice(l)),
              h('td',null,`${l.available_quantity}/${l.quantity}`),
              h('td',null,h('span',{className:`status-badge ${l.status}`},l.status)),
              h('td',null,l.status!=='removed'?h('button',{className:'btn btn-danger btn-sm',onClick:()=>this.removeListing(l.id)},'Remove'):h('span',{className:'muted small'},'Removed'))
            )))
          ))
        ):null,
        tab==='audit'?h('section',{className:'top-gap'},
          h('div',{className:'history-list'},this.state.logs.length?this.state.logs.map(x=>h('div',{className:'history-row',key:x.id},
            h('div',null,h('strong',null,x.action),h('p',{className:'muted small'},`${x.user_name||'System'} — ${x.details||''}`)),
            h('small',{className:'muted'},fmtTime(x.created_at))
          )):h('div',{className:'card'},h('p',{className:'muted'},'No activity recorded yet.')))
        ):null
      );
    }
  }

  class UserProfile extends Component{
    constructor(p){super(p);this.id=getQuery().get('id');this.state={loading:true,d:null,error:'',success:'',modAction:null,modReason:'',modDays:7}}
    componentDidMount(){this.load()}
    async load(){try{const d=await api('/api/users/'+this.id);this.setState({d,loading:false,error:''})}catch(e){this.setState({error:e.message,loading:false})}}
    async submitMod(e){e.preventDefault();try{const res=await api('/api/admin/users/'+this.id+'/moderate',{method:'POST',body:JSON.stringify({action:this.state.modAction,reason:this.state.modReason||'Policy violation',days:Number(this.state.modDays||7)})});this.setState({modAction:null,success:res.message,error:''});await this.load()}catch(err){this.setState({error:err.message,success:''})}}
    render(){
      if(this.state.loading)return h(Page,null,h('div',{className:'card'},'Loading student profile…'));
      if(!this.state.d)return h(Page,null,h(Notice,{message:this.state.error}));
      const d=this.state.d,u=d.user,isAdmin=d.isAdminViewer;
      return h(Page,null,
        h('div',{className:'profile-header card'},
          h('div',{className:'avatar'},u.full_name.charAt(0)),
          h('div',null,
            h('span',{className:'badge'},u.role==='admin'?'Administrator':'Student Profile'),
            h('h1',null,u.full_name),
            h('p',{className:'muted'},`Student ID: ${u.student_id}${isAdmin&&u.email?` · ${u.email}`:''}`),
            h('p',{className:'muted small'},`Member since ${fmtTime(u.created_at)}`),
            isAdmin&&u.account_status?h('div',{className:'tags'},h('span',{className:`status-badge ${u.account_status}`},u.account_status),u.warning_count?h('span',{className:'tag'},`${u.warning_count} warning(s)`):null):null
          ),
          isAdmin&&u.role!=='admin'?h('div',{className:'actions'},
            h('button',{className:'btn btn-outline btn-sm',onClick:()=>this.setState({modAction:'warn',modReason:'',modDays:7})},'Warn'),
            u.account_status!=='banned'?h('button',{className:'btn btn-outline btn-sm',onClick:()=>this.setState({modAction:'suspend',modReason:'',modDays:7})},'Suspend'):null,
            u.account_status!=='banned'?h('button',{className:'btn btn-danger btn-sm',onClick:()=>this.setState({modAction:'ban',modReason:'',modDays:7})},'Ban'):null,
            u.account_status!=='active'?h('button',{className:'btn btn-primary btn-sm',onClick:()=>this.setState({modAction:'restore',modReason:''})},'Restore'):null
          ):null
        ),
        h(Notice,{message:this.state.success,type:'success'}),
        h(Notice,{message:this.state.error,type:'error'}),
        this.state.modAction?h('div',{className:'card admin-mod-card top-gap'},
          h('div',{className:'listing-card-top'},h('h3',null,`${this.state.modAction.toUpperCase()} ${u.full_name}`),h('button',{className:'btn btn-outline btn-sm',onClick:()=>this.setState({modAction:null})},'Close')),
          h('form',{className:'form top-gap',onSubmit:e=>this.submitMod(e)},
            this.state.modAction==='suspend'?h('div',{className:'form-group'},h('label',{htmlFor:'up-days'},'Days'),h('input',{id:'up-days',type:'number',min:1,max:365,value:this.state.modDays,onChange:e=>this.setState({modDays:e.target.value}),required:true})):null,
            this.state.modAction!=='restore'?h('div',{className:'form-group'},h('label',{htmlFor:'up-reason'},'Reason'),h('textarea',{id:'up-reason',rows:3,value:this.state.modReason,onChange:e=>this.setState({modReason:e.target.value}),required:true})):null,
            h('button',{type:'submit',className:`btn ${this.state.modAction==='ban'?'btn-danger':'btn-primary'}`},'Confirm')
          )
        ):null,
        h('section',{className:'top-gap'},
          h('h2',null,`Active Listings (${d.listings.length})`),
          d.listings.length?h('div',{className:'item-grid'},d.listings.map(i=>h('article',{className:'card item-card',key:i.id},
            h('div',{className:'item-image'},i.image_data?h('img',{className:'product-image',src:i.image_data,alt:i.item_name}):h('div',{className:'item-image-placeholder'},i.category)),
            h('div',{className:'item-content'},
              h('h3',null,i.item_name),
              h('p',{className:'price'},displayPrice(i)),
              h('div',{className:'tags'},h('span',{className:'tag'},i.category),h('span',{className:`tag ${i.listing_type==='Rent'?'rent-tag':''}`},i.listing_type),h('span',{className:'tag'},i.location)),
              h('p',{className:'muted small'},`${i.available_quantity}/${i.quantity} available`),
              h('div',{className:'card-actions'},h('button',{className:'btn btn-outline',onClick:()=>this.props.app.navigate('/contact?id='+i.id)},'View Item'))
            )
          ))):h('div',{className:'card'},h('p',{className:'muted'},'No active listings right now.'))
        )
      );
    }
  }

  ReactDOM.render(h(App),document.getElementById('root'));
})();
