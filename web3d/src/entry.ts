// Normal visitors start the unchanged game. Self-test access is opt-in and server-authorized.
const testing=new URLSearchParams(location.search).has('research-test');
if(testing){
 document.title='Monster Munch City — own research test';
 const policy=document.createElement('meta');policy.name='referrer';policy.content='no-referrer';document.head.append(policy);
 document.body.innerHTML="<main style=\"max-width:42rem;margin:3rem auto;font:18px/1.5 system-ui;padding:1rem\">\n<h1>Researcher sign-in</h1><p>This access page is for the designated research administrator. Classroom collection is disabled.</p>\n<form id=\"signin\"><label>Email <input id=\"email\" type=\"email\" autocomplete=\"email\" required></label> <button>Send sign-in link</button></form>\n<section id=\"authorized\" hidden><p id=\"identity\"></p><label><input id=\"consent\" type=\"checkbox\"> I am testing the game myself and consent to uploading my identity-excluded Training Lab and gameplay records.</label>\n<p><button id=\"issue\">Authorize my new test session</button> <button id=\"renew\">Renew my test session</button> <button id=\"revoke\">Revoke my test session</button> <button id=\"logout\">Sign out</button></p>\n<p><a id=\"game\" hidden target=\"_blank\" rel=\"noreferrer noopener\">Open my authorized game</a></p>\n<p>Only you should use this link. Start a new adventure for a new authorization. Existing classroom or historical sessions are excluded. Grants last 14 minutes; return here to renew if needed.</p></section>\n<p id=\"status\" role=\"status\" aria-live=\"polite\"></p><p><a href=\"/\">Return to the game</a></p>\n</main>";
 void import('./research/adminAccess');
}else{void import('./main');}
export {};
