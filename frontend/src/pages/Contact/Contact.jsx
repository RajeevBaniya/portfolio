import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Swal from "sweetalert2";
import { FaPaperPlane } from "react-icons/fa";
import { sendEmail } from "../../utils/api";
import ChatWidget from "../../components/ChatWidget";

const Contact = () => {
  const askedForChat = useLocation().state?.view === "chat";
  const [view, setView] = useState(askedForChat ? "chat" : "form");
  const navigate = useNavigate();
  const showView = (key) => {
    setView(key);
    navigate(".", { replace: true, preventScrollReset: true, state: { view: key } });
  };
  const [formData, setFormData] = useState({
    fullname: "",
    email: "",
    message: ""
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    setIsSubmitting(true);
    
    try {
      const { fullname, email, message } = formData;
      const result = await sendEmail(fullname, email, message);
      
      if (result.success) {
        Swal.fire({
          title: "Success!",
          text: "Message sent successfully!",
          icon: "success",
        });
        setFormData({ fullname: "", email: "", message: "" });
      } else {
        throw Object.assign(new Error(result.error), { invalid: result.invalid });
      }
    } catch (error) {
      console.error("Error sending email:", error);
      Swal.fire({
        title: "Error!",
        text: error.invalid ? error.message : "Failed to send message. Please try again later.",
        icon: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="contact" data-page="contact">
      <header>
        <h2 className="h2 article-title">Contact</h2>
      </header>

      <div className="contact-switch">
        {[
          ["chat", "✦ Chat with Jeeva"],
          ["form", "✉ Contact form"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={view === key ? "navbar-link active" : "navbar-link"}
            aria-pressed={view === key}
            onClick={() => showView(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="contact-chat" hidden={view !== "chat"}>
        <ChatWidget />
      </div>

      <section className="contact-form" hidden={view !== "form"}>
        <h3 className="h3 form-title">Contact Form</h3>

        <form
          className="form"
          onSubmit={onSubmit}
        >
          <div className="input-wrapper">
            <input
              type="text"
              name="fullname"
              className="form-input"
              placeholder="Full name"
              aria-label="Full name"
              maxLength={100}
              value={formData.fullname}
              onChange={handleChange}
              required
            />

            <input
              type="email"
              name="email"
              className="form-input"
              placeholder="Email address"
              aria-label="Email address"
              maxLength={254}
              value={formData.email}
              onChange={handleChange}
              required
            />
          </div>

          <textarea
            name="message"
            className="form-input"
            placeholder="Your Message"
            aria-label="Your message"
            maxLength={2000}
            value={formData.message}
            onChange={handleChange}
            required
          ></textarea>

          <button 
            className="form-btn" 
            type="submit" 
            data-form-btn
            disabled={isSubmitting}
          >
            <FaPaperPlane aria-hidden="true" />
            <span>{isSubmitting ? "Sending..." : "Send Message"}</span>
          </button>
        </form>
      </section>

      <section className="mapbox" data-mapbox>
        <figure>
          <iframe
            title="Map of Bengaluru"
            src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d248849.90089923568!2d77.46612624848429!3d12.953945614209816!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3bae1670c9b44e6d%3A0xf8dfc3e8517e4fe0!2sBengaluru%2C%20Karnataka!5e0!3m2!1sen!2sin!4v1753280232945!5m2!1sen!2sin"
            width="600"
            height="450"
            allowFullScreen=""
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          ></iframe>
        </figure>
      </section>
    </section>
  );
};

export default Contact;