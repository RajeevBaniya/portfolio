/* eslint-disable react/no-unescaped-entities */

import Service from "./Service";
import TechStack from "./TechStack";

const servicesData = [
  {
    icon: "/images/icon-dev.svg",
    title: "Frontend Development",
    description:
      "I build clean, responsive interfaces that feel fast and simple to use, on both phones and computers.",
  },
  {
    icon: "/images/icon-dev.svg",
    title: "Backend Development",
    description:
      "I build the logic behind the screen: secure logins, reliable APIs, real-time updates and databases that stay quick as data grows.",
  },
  {
    icon: "/images/icon-dev.svg",
    title: "Cloud & DevOps",
    description:
      "I take applications from my computer to the cloud and make releasing updates smooth and repeatable.",
  },
  {
    icon: "/images/icon-dev.svg",
    title: "AI Integration",
    description:
      "I bring AI into applications where it solves a real need, from smart features to agents that handle tasks, and make sure it works reliably with the rest of the product.",
  },
];

const About = () => {
  return (
    <article className="about  active" data-page="about">
      <header>
        <h2 className="h2 article-title">About me</h2>
      </header>

      <section className="about-text">
        <p>Hello ! I'm Rajeev Baniya.</p>

        <p>
          Skilled in building full-stack and real-time applications with a
          strong focus on backend systems, API design, and performance
          optimization actively exploring LLMs, AI-powered workflows and
          cloud-native technologies.
        </p>
      </section>


      <section className="service">
        <h3 className="h3 service-title">What I do</h3>

        <ul className="service-list">
          {servicesData.map((service, index) => (
            <Service
              key={index}
              icon={service.icon}
              title={service.title}
              description={service.description}
            />
          ))}
        </ul>
      </section>
      <TechStack />
    </article>
  );
};

export default About;
