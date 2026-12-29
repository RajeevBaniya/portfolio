import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
} from "react-router-dom";
import About from './pages/About/About.jsx';
import Resume from './pages/Resume/Resume.jsx';
import Portfolio from './pages/Portfolio/Portfolio.jsx';
import Contact from './pages/Contact/Contact.jsx';
import { installBlockInspect } from './utils/blockInspect.js';

installBlockInspect();

const router = createBrowserRouter([
  {
    path: "/",
    element: <App/>,
    children: [
      {
        path: "/",
        element: <About/>
      },
      {
        path: "/resume",
        element: <Resume/>
      },
      {
        path: "/projects",
        element: <Portfolio/>,
      },
      {
        path: "/portfolio",
        element: <Navigate to="/projects" replace />
      },
      {
        path: "contact",
        element: <Contact/>
      },
      {
        path: "reply/:id",
        lazy: async () => ({ Component: (await import('./pages/Reply/Reply.jsx')).default })
      },
      {
        path: "*",
        element: <Navigate to="/" replace />
      }
    ]
  },
]);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
     <RouterProvider router={router} />
  </React.StrictMode>,
)
