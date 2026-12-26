import { CATEGORIES, ARCHIVE_PRODUCTS } from "./catalog-data.js";

const get = id => document.getElementById(id);
const wrap = (tag, cls, value) => {
  const node=document.createElement(tag);
  if(cls) node.className=cls;
  if(value!==undefined) node.textContent=value;
  return node;
};
const createRfqUrl=(title)=>"contact.html?item="+encodeURIComponent(title)+"#rfq";
const search=get("industrialSearch");
const filterBox=get("shopFilters");
const grid=get("industrialGrid");
let active="all";

function renderFilters(){
  filterBox.replaceChildren();
  const options=[{id:"all",title:"همه محصولات"},...CATEGORIES.map(c=>({id:c.id,title:c.title}))];
  for(const opt of options){
    const button=wrap("button",active===opt.id?"active":"",""+opt.title);
    button.type="button";
    button.setAttribute("aria-pressed",String(active===opt.id));
    button.onclick=()=>{ active=opt.id;renderFilters();renderCategories();};
    filterBox.append(button);
  }
}
function itemMatches(category, query){
 const corpus=[category.title,category.description,...category.items,...category.checks].join(" ").replaceAll("ي","ی").replaceAll("ك","ک").toLocaleLowerCase("fa");
 return corpus.includes(query);
}
function renderCategories(){
 const query=search.value.trim().replaceAll("ي","ی").replaceAll("ك","ک").toLocaleLowerCase("fa").slice(0,100);
 const found=CATEGORIES.filter(category=>(active==="all"||category.id===active)&&itemMatches(category,query));
 const fragment=document.createDocumentFragment();
 for(const group of found){
  const card=wrap("article","card industrial-card");
  card.append(wrap("div","industrial-icon",group.icon));
  const inner=wrap("div","cardbody");
  inner.append(wrap("div","tag","گروه تخصصی تجهیزات"),wrap("h3","",group.title),wrap("p","",group.description));
  const ul=wrap("ul","spec-list");
  for(const item of group.items){
   if(query && !itemMatches({...group,title:item,description:"",items:[],checks:[]},query)&&active==="all"){}
   const li=wrap("li");
   const link=wrap("a","",item);link.href=createRfqUrl(item);
   li.append(link);ul.append(li);
  }
  const specs=wrap("p","checks","برای استعلام: "+group.checks.join(" • "));
  const action=wrap("a","textlink","استعلام تجهیزات این گروه ←");action.href=createRfqUrl(group.title);
  inner.append(ul,specs,action);card.append(inner);fragment.append(card);
 }
 if(!found.length)fragment.append(wrap("p","notice","موردی پیدا نشد؛ برای قطعات خارج از فهرست می‌توانید استعلام عمومی ارسال کنید."));
 grid.replaceChildren(fragment);
 get("searchCount").textContent=found.length+" دسته از "+CATEGORIES.length+" دسته تخصصی";
}
function renderArchivedProducts(){
 const root=get("archiveProductGrid"),fragment=document.createDocumentFragment();
 for(const product of ARCHIVE_PRODUCTS){
   const card=wrap("article","card product");
   const image=wrap("img");image.src="assets/"+product.image;image.alt="تصویر آرشیوی "+product.title;image.loading="lazy";
   const body=wrap("div","cardbody");
   body.append(wrap("div","tag","موجود در آرشیو فروشگاه سابق"),wrap("h3","",product.title),wrap("p","","مشخصات و امکان تأمین نیازمند بررسی با بخش فروش است."));
   const a=wrap("a","textlink","استعلام همین محصول ←");a.href=createRfqUrl(product.title);
   body.append(a);card.append(image,body);fragment.append(card);
 }
 root.replaceChildren(fragment);
}
search.addEventListener("input",renderCategories);
renderFilters();
renderCategories();
renderArchivedProducts();
