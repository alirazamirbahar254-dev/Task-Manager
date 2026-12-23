import api_base_url from "./config.js";
import { loadProfileImage } from "./profileimage.js";
// =============================
// App State

// =============================
let tasks = [];
let editcard = null;
let activecard = null;
let activeColumn = null;
let box = null;
let collapsebtn = {};
let deletetask = null;
let lastdeletedtask = null;
let undoTimer = null;
let addedcard = null;
let deletecard = null;
// =============================
// Initialize After DOM Load
// =============================

document.addEventListener("DOMContentLoaded", () => {

  const input = document.querySelector("#column1");
  const description = document.querySelector("#column2");
  const columnbox = document.querySelector(".columnbox");
  const addbtns = document.querySelectorAll(".add-btn");
  const addConfirmBtn = document.querySelector("#columnbtn2");
  const cancelBtn = document.querySelector("#columnbtn1");
  const menuBtn = document.querySelector("#btn");
  const menu = document.querySelector(".menu");
  const themeBtn = document.querySelector("#them");
  
  const searchInput = document.querySelector("#search");
  const searchbtn = document.querySelector("#searchbtn");

  const sortbtn = document.querySelector(".sort-btn");
  const sortmenu = document.querySelector(".sort-menu");

  const yes = document.querySelector(".yes");
  const no = document.querySelector(".no");
  const boxd = document.querySelector(".boxd");
  const undobox = document.querySelector(".undo-box");
  const undobtn = document.querySelector(".undo-btn");

  // -----------------------------
  // Load and Save Tasks
  // -----------------------------

  async function ks() {
  try {
    const response = await apifetch(`${api_base_url}/tasks`,{
    method: "GET",
  headers : {
  "content-type":"application/json",
  },
 })

     const data = await response.json();

    tasks = Array.isArray(data) ? data : [];

    renderboard();

  } catch (error) {
    console.error("Failed to load tasks:", error.message);
    tasks = [];
  }
}

function saveTasks() {
  localStorage.setItem("tasks", JSON.stringify(tasks));
}

fetch("./profile/profile.html")

  .then(response => response.text())
  .then(html => {
    document.querySelector("#profile-container").innerHTML = html;
    const script = document.createElement("script");
    script.type = "module";
    script.src = "./profile/profile.js";

    script.onload = () => {
    lucide.createIcons();
    loadProfileImage();
};

  document.body.appendChild(script);
 
  const profilebtn = document.querySelector("#profilebtn");
  const profilemenu = document.querySelector(".profile-menu");

  document.addEventListener("click", (e) => {
  if (!profilebtn.contains(e.target) &&
      !profilemenu.contains(e.target)) {
    profilemenu.classList.remove("active");
  }
});

 profilebtn.addEventListener("click", () => {
  profilemenu.classList.toggle("active")
 })
    
    //user logout function
  const logout = document.querySelector("#logout");
  logout.addEventListener("click", async() =>{
  const response = await fetch(`${api_base_url}/auth/logout`,{

    method: "POST",
    credentials: "include",
    
  })

   if(response.ok){
    console.log("logout successful")
    window.location = "signin.html"
 
    }

  })

  })

  .catch(error => console.error("Profile load error:", error));

  // -----------------------------
  // Build Card UI
  // -----------------------------

  function createCardElement(task) {
    if (!task) return document.createElement("div");
/* Destructure task data */

  const {title, description, id, columnid } = task;

    const div = document.createElement("div");
    div.classList.add("card");
    div.dataset.id = id;
    div.draggable = true;
    div.innerHTML = `
      <button class="dropdownbtn"  data-action="dropdown">⋮</button>
      <h4>${title}</h4>
      <p>${description}</p>
      <div class="statusBaar">
        <button class="status-btn"  data-action="status"  data-column="backlogs">Backlogs</button>
        <button class="status-btn"  data-action="status"  data-column="todo">Todo</button>
        <button class="status-btn"  data-action="status"  data-column="inprogress">In progress</button>
        <button class="status-btn"  data-action="status"  data-column="done">Done</button>
        <button class="copy_btn"  data-action="copy">📋copy </button>
        <button class="edit-btn"    data-action="edit">✏️ Edit </button>
        <button class="delete-btn"  data-action="delete">🗑️ Delete </button>
      </div>
`

/*******************************************
// TODO : Drag ============================
// - Complete drag-and-drop logic.
//  -Remaining:
// - Insert card between other cards
// - Smooth drag animation
// - Improve drop position detection
// - Update localStorage after final drop
*******************************************/
    div.addEventListener("dragstart", (e) => {
    e.dataTransfer.setData("text/plain", id);
    });

    // dropdown toggle (status menu)
    const dropdownbtn = div.querySelector(".dropdownbtn");
    const statusBaar = div.querySelector(".statusBaar");

    dropdownbtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const wasOpen = statusBaar.classList.contains("active");
      document.querySelectorAll(".statusBaar").forEach(m => {
        m.classList.remove("active");
      });
      if (!wasOpen) {
        statusBaar.classList.add("active");
      }
    });
    return div;

  }

function dropzoone() {
document.querySelectorAll(".box").forEach(box => {
box.addEventListener("dragover", (e) => {
e.preventDefault();

})

box.addEventListener("drop", (e) =>{
e.preventDefault();
const id = Number(e.dataTransfer.getData("text/plain"));
const task = tasks.find(t => Number(t.id) === id);
const columnid = box.closest(".column").id;
task.columnid = columnid;

try{ 
apifetch(`${api_base_url}/tasks/${id}`, {
  method: "PUT",
  headers : {
  "content-type":"application/json",
  },

  body : JSON.stringify(task)
})

}catch(error){
  console.error("update api failed", error)
}

renderboard();

})
})
}

/***************************
 *Delete Undo delete panel 
***************************/

  if (no) {
    no.addEventListener("click", () => {
      boxd.classList.remove("active");
    });
  }

//Delete confirmation */

  if (yes) {
    yes.addEventListener("click", () => { 
    if (!deletetask || !deletecard) return;

const finalizeDelete = async () => {
  if (!deletetask) return;

  try {
    const response = await apifetch(`${api_base_url}/tasks/${deletetask.id}`,
      {
    
        method: "DELETE",
        headers :{
          "content-type" : "application/JSON",
        }
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to delete task");
    }

    lastdeletedtask = deletetask;
    tasks = tasks.filter(t => t.id !== deletetask.id);

    deletetask = null;
    deletecard = null;

    renderboard();
    boxd.classList.remove("active");

    if (undobox) undobox.classList.add("active");

    undoTimer = setTimeout(() => {
      undobox.classList.remove("active");
      lastdeletedtask = null;
    }, 3000);

  } catch (error) {
    console.error("Failed to delete task:", error.message);
  }
};

      deletecard.classList.add("delete-animation");
      deletecard.addEventListener("animationend", finalizeDelete, { once: true });
    });
  }

  /* Restore deleted card */
if (undobtn) {
  undobtn.addEventListener("click", async () => {
    clearTimeout(undoTimer);

    if (!lastdeletedtask) return;
    try {
      const response = await apifetch(`${api_base_url}/tasks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: lastdeletedtask.title,
          description: lastdeletedtask.description,
          columnid: lastdeletedtask.columnid,
          completed: lastdeletedtask.completed
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to restore task");
      }

      tasks.push(data);
      lastdeletedtask = null;

      renderboard();

      if (undobox) undobox.classList.remove("active");

    } catch (error) {
      console.error("Failed to restore task:", error.message);
    }
  });
}

  // -----------------------------
  // Board Rendering
  // -----------------------------
  function updateCounts() {
    document.querySelectorAll(".column").forEach(column => {
      const cardCount = column.querySelectorAll(".card").length;
      const badge = column.querySelector(".count-badge");
      if (badge) {
        badge.textContent = cardCount;
      }
    });
  }
  
  // -----------------------------
  // Column Collapse Handling
  // -----------------------------

  function syncCollapseIcon(button, box) {
    console.log("box classes:", box.className);
    
    const icon = button.querySelector(".collapse-icon");
    if (!icon) return;

    if (box.classList.contains("active")) {
      icon.classList.remove("ti-arrows-minimize");
      icon.classList.add("ti-arrows-maximize");
    } else {
      icon.classList.remove("ti-arrows-maximize");
      icon.classList.add("ti-arrows-minimize");
    }
  }

  function collapse() {
  
  JSON.parse(localStorage.getItem("collapsebtn")) || {};
    document.querySelectorAll(".collapse-btn").forEach(button => {
      button.addEventListener("click", () => {

        const column = button.closest(".column");
        const box = column.querySelector(".box");
         console.log("box classes:", box.className);
console.log("column classes:", column.className);

        box.classList.toggle("active");
        column.classList.toggle("collapsed");
        collapsebtn[column.id] = column.classList.contains("collapsed");

       console.log("active:", box.classList.contains("active"));
console.log("collapsed:", column.classList.contains("collapsed"));

        syncCollapseIcon(button, box);
        if(collapsebtn[column.id]){
         box.classList.contains("active");
        } 

        /* Save collapse state */
        try{
          localStorage.setItem("collapsebtn", JSON.stringify(collapsebtn));
        }catch(error){
          console.error("Error saving collapse state to localStorage:", error.message);
          collapsebtn = {};
        }

      });
    });
  }

  // -----------------------------
  // Sorting Logic
  // -----------------------------

  function sort() {
    const sortmenu = document.querySelector(".sort-menu");
    if (!sortmenu) return;

    sortmenu.addEventListener("click", (e) => {
      const option = e.target.closest("button[data-sort]");
      if (!option || !sortmenu.contains(option)) return;

      let compare;
      switch (option.dataset.sort) {
        case "newest":
          compare = (a, b) => {
            const leftId = BigInt(a.id);
            const rightId = BigInt(b.id);
            return leftId < rightId ? 1 : leftId > rightId ? -1 : 0;
          };
          break;
        case "oldest":
          compare = (a, b) => {
            const leftId = BigInt(a.id);
            const rightId = BigInt(b.id);
            return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
          };
          break;
        case "az":
          compare = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
          break;
        case "za":
          compare = (a, b) => b.title.localeCompare(a.title, undefined, { sensitivity: "base" });
          break;
        default:
          return;
      }

      tasks = [...tasks].sort(compare);
      renderboard();
    });
  }

// -----------------------------
// Render Tasks to the Screen
// -----------------------------

  function renderboard() {
    document.querySelectorAll(".box").forEach(b => {
      b.innerHTML = "";
    });

    tasks = tasks.filter(t => t && t.id);
    saveTasks();

    tasks.forEach(task => {
      const div = createCardElement(task);
      const targetBox = document.querySelector(`#${task.columnid} .box`);
      if (targetBox) {
        targetBox.appendChild(div);
      }
    });

    /* Empty state rendering */
    document.querySelectorAll(".column").forEach(column => {
      const box = column.querySelector(".box");
      const card = column.querySelectorAll(".card").length;
      if (card === 0) {
        const empty = document.createElement("div");
        empty.textContent = "No tasks yet";
        empty.classList.add("empty-state");
        const icon = document.createElement("i")
        icon.setAttribute("data-lucide", "package-open");
        empty.appendChild(icon);
        box.appendChild(empty);
        lucide.createIcons();
      }
    });

    updateCounts();
  }


  // -----------------------------
  // Add and Edit Modal Flow
  // -----------------------------
  addbtns.forEach(button => {
    button.addEventListener("click", (e) => {
      e.stopPropagation();
      const columnid = e.target.dataset.column;
      activeColumn = document.getElementById(columnid);
      box = activeColumn.querySelector(".box");
      columnbox.classList.add("active");
    });
  });

// Shortcut: Ctrl + O opens the add popup

document.addEventListener("keydown", (e) => {
  if(e.ctrlKey && e.key === "o"){
    e.preventDefault();

/* Open the add popup with Ctrl + O */
    activeColumn = document.getElementById("backlogs");
    box = activeColumn.querySelector(".box");

    columnbox.classList.add("active");
  }
});

  if(addConfirmBtn) {
    addConfirmBtn.addEventListener("click", () => {
      submitCard();
    });
  }

  // Enter submits the current card

  if (input) {
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submitCard();
        updateCounts();
      }
    });
  }

// Ctrl + Enter submits from the description field

  if (description) {
    description.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        submitCard();
      }
    });
  }

  async function submitCard() {
     if (!input.value.trim()) {
        alert("Task title cannot be empty!");
        return;
    }

    if (editcard) {
      
/* Duplicate title check */
    const isDuplicate = tasks.some(t =>t.id !== editcard.id && t.title.trim().toLowerCase() === input.value.trim().toLowerCase())
    if(isDuplicate ){
     alert("A task with this title already exists!");
     return
    }

      editcard.title = input.value;
      editcard.description = description.value;

      await apifetch(`${api_base_url}/tasks/${editcard.id}`,{
        method : "PUT",
        headers : {
        "content-type":"application/json",
        },

        body : JSON.stringify(editcard),
        })

      if (activecard) {
        activecard.querySelector("h4").textContent = input.value;
        activecard.querySelector("p").textContent = description.value;
      }

      editcard = null;
      activecard = null;

    } else {
    
/* Create the new card object */

    const newCard = {
  title: input.value,
  description: description.value,
  columnid: activeColumn.id,
  completed: false,
};

try {
  const response = await apifetch(`${api_base_url}/tasks`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(newCard)
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Failed to create task");
  }

  tasks.push(data);
  renderboard();

} catch (error) {
  console.error("Failed to create task:", error.message);
}
}
    input.value = "";
    description.value = "";
    columnbox.classList.remove("active");
}

  if (cancelBtn) {
    cancelBtn.addEventListener("click", () => {
      columnbox.classList.remove("active");
      editcard = null;
      activecard = null;
      input.value = "";
      description.value = "";
    });
  }

  // -----------------------------
  // Menu and Theme Controls
  // -----------------------------
  if (menuBtn && menu) {
    menuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      menu.classList.toggle("active");
    });
  }

  // Theme toggle
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const isdark = document.body.classList.toggle("dark");
      themeBtn.textContent = isdark ? "☀️" : "🌙";
      localStorage.setItem("theme", isdark ? "dark" : "light");
    });
  }
  




// Refresh access token using refresh token cookie
const refreshtoken = async () => {
console.log("REFRESH FUNCTION CALLED")
const response = await fetch(`${api_base_url}/auth/refresh`,{

method:"POST",
credentials: "include"  

})

const data = await response.json()
localStorage.setItem("token", data.token)

}

//refresh token fuction provider for all api req
const apifetch = async (url, options) => {
const token1 = localStorage.getItem("token")
options.headers = {
  ...options.headers,
  "Authorization" : `bearer ${token1}`
}

let response = await fetch(url, options)

if(response.status === 401){
await refreshtoken()
const token = localStorage.getItem("token")

options.headers = {
 ...options.headers,
 "Authorization" : `bearer ${token}`

}

response = await fetch(url, options);

}
return response;
}

  // Generic toggle helper
  function toggle(targetbtn, targetmenu, activeClass = "active") {
    if (!targetbtn || !targetmenu) return;
    targetbtn.addEventListener("click", (e) => {
      e.stopPropagation();
      targetmenu.classList.toggle("active");
    });
    targetmenu.addEventListener("click", (e) => {
      e.stopPropagation();
    });
    document.addEventListener("click", (e) => {
      targetmenu.classList.remove("active");
    });
    
  }

  toggle(sortbtn, sortmenu);
  toggle(menuBtn, menu);

  // Close open dropdowns and side menu
  document.addEventListener("click", () => {
    if (menu) menu.classList.remove("active");
    document.querySelectorAll(".statusBaar").forEach(s => {
      s.classList.remove("active");
    });
  });

  // Close popup when clicking outside
  document.addEventListener("click", (e) => {
    if (
      columnbox &&
      !columnbox.contains(e.target) &&
      !e.target.closest(".add-btn") &&
      !e.target.closest(".edit-btn")
    ) {
      columnbox.classList.remove("active");
    }
  });

  // -----------------------------
  // Initialize App State
  // -----------------------------
  ks();
  if (themeBtn) {
    if (localStorage.getItem("theme") === "dark") {
      document.body.classList.add("dark");
      themeBtn.textContent = "☀️";
    } else {
      themeBtn.textContent = "🌙";
    }
  }

  collapsebtn = JSON.parse(localStorage.getItem("collapsebtn")) || {};
  document.querySelectorAll(".column").forEach(column => {
    const box = column.querySelector(".box");
    const button = column.querySelector(".collapse-btn");
    column.classList.toggle("collapsed", Boolean(collapsebtn[column.id]));
    if (collapsebtn[column.id]) {
      box.classList.add("active");
    } else {
      box.classList.remove("active");
    }
    syncCollapseIcon(button, box);
  });

  dropzoone();
  updateCounts();
  collapse();
  search();
  sort();

  // -----------------------------
  // Card Action Delegation
  // -----------------------------

   document.querySelector(".section").addEventListener("click", (e) => {

    const button = e.target.closest("button");
    if (!button) return;

    const action = button.dataset.action;
    if (!action) return;

    console.log(action);

    if (action === "copy") {
      const card = button.closest(".card");
      if (!card) return;
      const text = ["h4", "p"]
        .map(selector => card.querySelector(selector)?.textContent.trim())
        .filter(Boolean)
        .join("\n");
      navigator.clipboard.writeText(text)
        .catch(error => console.error("Failed to copy card text:", error));
    }

    if (action === "delete") {
    const card = button.closest(".card");
    deletecard = card;
    const id = Number(card.dataset.id);
    const task = tasks.find(t => Number(t.id) === id);
    deletetask = task;
    boxd.classList.add("active");
}

/* Edit action via delegation */

    if(action === "edit"){
    
    const card = button.closest(".card");
    const id = Number(card.dataset.id);
    const task = tasks.find(t => Number(t.id) === id);

    input.value = task.title;
    description.value = task.description;

    columnbox.classList.add("active");
    editcard = task;
    activecard = card;

}
// Change card column from status action

    if(action === "status"){

    const card = button.closest(".card");
    const columnid = button.dataset.column
    const id = Number(card.dataset.id);
    const task = tasks.find(t => Number(t.id) === id);
    task.columnid = columnid;
    try{
       apifetch(`${api_base_url}/tasks/${id}`, {
      method : "PUT",
      headers: { 
        "content-type":"application/json",
      },
                                      
       body : JSON.stringify(task),
     })
     
    }catch(error){
      console.error("failed api to update tasks:",error);
    }
    
    renderboard();
}

    }
);

// -----------------------------
// Search Cards
// -----------------------------

function search() {
  const searchInput = document.querySelector("#search");
  if (!searchInput) return;

  searchInput.addEventListener("input", () => {
    const text = searchInput.value.trim().toLowerCase();
    const card = document.querySelectorAll(".card");

    card.forEach(card => {
      const title = card.querySelector("h4").textContent.toLowerCase();
      const description = card.querySelector("p").textContent.toLowerCase();

      if (title.includes(text) || description.includes(text)) {
        card.style.display = "";
      } else {
        card.style.display = "none";
      }
    });
  });
}

});
//for icons
lucide.createIcons();
